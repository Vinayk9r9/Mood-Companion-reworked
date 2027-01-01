"""Restricted remote-testing entry point; deliberately separate from server:app."""
import asyncio
import base64
import hashlib
import hmac
import io
import json
import re
import time
from collections import defaultdict, deque
from pathlib import Path
from urllib.parse import urlsplit

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import HTMLResponse, JSONResponse, Response
from fastapi.routing import APIRoute
from fastapi.staticfiles import StaticFiles
from PIL import Image, UnidentifiedImageError

from beta_setup import CONFIG, NAME, validate_origin

# Only these existing read-only discovery routes are imported. No WebSocket,
# host microphone, model preparation, hosted AI, arbitrary proxy or docs.
DISCOVERY = {
    "/api/discover/screen", "/api/screen/{kind}/{number}",
    "/api/discover/music", "/api/music",
}


def build_app(config, backend, dist: Path):
    origin = validate_origin(config["origin"])
    host = urlsplit(origin).hostname
    testers = config["testers"]
    if (not isinstance(testers, dict) or not 1 <= len(testers) <= 5
            or any(not NAME.fullmatch(name) or not re.fullmatch(r"[a-f0-9]{64}", digest)
                   for name, digest in testers.items())):
        raise ValueError("Invalid tester configuration. Run beta_setup.py.")
    index = (dist / "index.html").read_text(encoding="utf-8")
    if "</head>" not in index:
        raise ValueError("Build the frontend before starting the beta server.")
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    counters = defaultdict(deque)
    camera_lock = asyncio.Lock()
    chat_lock = asyncio.Lock()

    def limit(key, count, seconds):
        now = time.monotonic()
        bucket = counters[key]
        while bucket and bucket[0] <= now - seconds:
            bucket.popleft()
        if len(bucket) >= count:
            return False
        bucket.append(now)
        return True

    def authenticate(header):
        if not header.startswith("Basic ") or len(header) > 512:
            return None
        try:
            name, password = base64.b64decode(header[6:], validate=True).decode().split(":", 1)
        except (ValueError, UnicodeError):
            return None
        digest = hashlib.sha256(password.encode()).hexdigest()
        expected = testers.get(name)
        if hmac.compare_digest(digest, expected or "0" * 64) and expected:
            return name
        return None

    def denied(status, detail):
        return JSONResponse({"detail": detail}, status_code=status)

    def secured(response):
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["Permissions-Policy"] = "camera=(self), microphone=(self), geolocation=()"
        return response

    @app.middleware("http")
    async def gate(request: Request, call_next):
        # Dev tunnels may preserve the forwarded host or rewrite it to loopback.
        # Never trust arbitrary X-Forwarded-* headers; only the configured origin.
        if request.headers.get("host") not in (host, "127.0.0.1:8001", "localhost:8001"):
            return secured(denied(403, "Unexpected beta host"))
        path = request.url.path
        site = request.headers.get("sec-fetch-site")
        supplied_origin = request.headers.get("origin")
        if supplied_origin and supplied_origin != origin:
            return secured(denied(403, "Unexpected origin"))
        if site in ("cross-site", "same-site") and not (path in ("/", "/index.html") and request.method == "GET"):
            return secured(denied(403, "Cross-site request blocked"))
        if request.method not in ("GET", "HEAD", "POST"):
            return secured(denied(405, "Method not allowed"))
        if request.method == "POST" and supplied_origin != origin:
            return secured(denied(403, "Same-origin HTTPS required"))
        authorization = request.headers.get("authorization", "")
        tester = authenticate(authorization)
        if not tester:
            if authorization and not limit(("auth",), 20, 60):
                return secured(denied(429, "Too many login attempts; wait one minute"))
            return secured(Response("Tester sign-in required", status_code=401,
                                     headers={"WWW-Authenticate": 'Basic realm="Mood Companion beta"'}))
        request.state.tester = tester
        if path.startswith("/api/"):
            category = ("frame" if path == "/api/frame" else
                        "chat" if path == "/api/chat" else "other")
            per_minute, total_minute = {"frame": (180, 600), "chat": (10, 25),
                                        "other": (40, 120)}[category]
            if not (limit((tester, category), per_minute, 60)
                    and limit(("*", category), total_minute, 60)):
                return secured(denied(429, "Beta usage limit reached; retry later"))
            if category != "frame" and not (
                limit((tester, category, "hour"), 80 if category == "chat" else 220, 3600)
                and limit(("*", category, "hour"), 160 if category == "chat" else 440, 3600)
            ):
                return secured(denied(429, "Hourly beta usage limit reached"))
        if request.method == "POST":
            max_size = 500000 if path == "/api/frame" else 24000
            length = request.headers.get("content-length", "")
            if (not length.isascii() or not length.isdigit() or len(length) > 8
                    or not 0 < int(length) <= max_size
                    or request.headers.get("transfer-encoding")
                    or request.headers.get("content-encoding", "identity") != "identity"):
                return secured(denied(413, "Invalid or oversized request"))
        return secured(await call_next(request))

    @app.get("/")
    @app.get("/index.html")
    async def home(request: Request):
        # Username is allowlisted; used only to namespace local browser storage.
        marker = f'<meta name="mood-beta-tester" content="{request.state.tester}">'
        return HTMLResponse(index.replace("</head>", marker + "</head>", 1))

    @app.get("/api/chat/status")
    async def chat_status():
        return {"hosted_configured": False}

    @app.post("/api/chat")
    async def chat(request: Request, body: backend.ChatRequest):
        if body.mode != "local" or body.hosted_consent or body.allow_actions:
            raise HTTPException(403, "Beta supports local Q&A only; hosted AI and AI actions are off.")
        if chat_lock.locked():
            raise HTTPException(429, "Assistant busy; try again shortly.")
        async with chat_lock:
            return await backend.local_chat(request, body)

    @app.post("/api/frame")
    async def frame(request: Request, engine: str = "emotiefflib", compare: bool = False):
        if engine not in ("emotiefflib", "mobilefacenet") or compare:
            raise HTTPException(400, "Select one expression model in beta.")
        if request.headers.get("content-type") != "image/jpeg":
            raise HTTPException(400, "Expected JPEG")
        # Inspect dimensions before invoking the OpenCV decoder.
        try:
            raw = await request.body()
            if not 0 < len(raw) <= 500000:
                raise ValueError("Invalid image size")
            with Image.open(io.BytesIO(raw), formats=["JPEG"]) as image:
                if image.format != "JPEG" or max(image.size) > 1024 or min(image.size) < 1:
                    raise ValueError("Invalid dimensions")
                image.verify()
        except (OSError, ValueError, UnidentifiedImageError, Image.DecompressionBombError):
            raise HTTPException(400, "Invalid or oversized JPEG") from None
        if camera_lock.locked():
            raise HTTPException(429, "Camera analysis busy; retry shortly.")
        async with camera_lock:
            return await backend.frame(request, engine, False)

    for route in backend.app.routes:
        if isinstance(route, APIRoute) and route.path in DISCOVERY and route.methods == {"GET"}:
            app.add_api_route(route.path, route.endpoint, methods=["GET"])
    for folder in ("assets", "fun-gifs"):
        if (dist / folder).is_dir():
            app.mount("/" + folder, StaticFiles(directory=dist / folder))
    return app


def create_app():
    import server
    config = json.loads(CONFIG.read_text(encoding="utf-8"))
    return build_app(config, server, Path(__file__).with_name("dist"))
