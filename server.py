from typing import Literal
import asyncio
from pydantic import BaseModel, Field
from starlette.responses import Response, StreamingResponse
import os, time, cv2, httpx, numpy as np
from dotenv import load_dotenv
from fastapi import FastAPI, Request, HTTPException, Query
from fastapi.staticfiles import StaticFiles
from starlette.concurrency import run_in_threadpool
from starlette.middleware.trustedhost import TrustedHostMiddleware
from vision import predict, warm_expression
from local_voice import voice_socket
from local_dictation import load_model, MODEL_PATH
from local_signals import text_signal, installed
from local_tts import synthesize, speech_chunks, SAMPLE_RATE
from local_chat import chat_answer, IncompleteAnswer, warm_chat, requested_model
from hosted_chat import hosted_answer, hosted_config
from tmdb_discovery import discover as discover_tmdb
from music_discovery import discover_music, MUSICBRAINZ, MusicBrainzRateLimiter

load_dotenv()
app = FastAPI()
app.add_middleware(
    TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost", "testserver"]
)


@app.middleware("http")
async def local(request: Request, call_next):
    if (
        request.headers.get("sec-fetch-site") == "cross-site"
        or request.headers.get("origin", "http://" + request.headers["host"])
        != "http://" + request.headers["host"]
    ):
        return Response(status_code=403)
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    return response


@app.post("/api/frame")
async def frame(request: Request, engine: Literal["mobilefacenet", "emotiefflib"] = "mobilefacenet", compare: bool = False):
    if (
        request.headers.get("content-type") != "image/jpeg"
        or not 0 < int(request.headers.get("content-length", "0")) <= 500000
    ):
        raise HTTPException(400, "Expected a small JPEG")
    image = cv2.imdecode(
        np.frombuffer(await request.body(), np.uint8), cv2.IMREAD_COLOR
    )
    if image is None or max(image.shape) > 1024:
        raise HTTPException(400, "Invalid frame")
    return await run_in_threadpool(predict, image, engine, compare)


cache = {}


async def fetch(url, params, headers=None):
    key = (url, str(params))
    if key in cache and cache[key][0] > time.monotonic():
        return cache[key][1]
    try:
        async with httpx.AsyncClient(timeout=8) as client:
            r = await client.get(url, params=params, headers=headers)
            if r.status_code == 429:
                raise HTTPException(429, "Provider limit reached. Try later.")
            r.raise_for_status()
            data = r.json()
    except (httpx.HTTPError, ValueError):
        raise HTTPException(
            503, "Provider unavailable. Check credentials or retry later."
        )
    if len(cache) >= 100:
        cache.clear()
    cache[key] = (time.monotonic() + 900, data)
    return data


def secret(name):
    key = os.getenv(name)
    if not key:
        raise HTTPException(
            503, "Add " + name + " to .env and restart to use this service."
        )
    return key


country = Query("IN", pattern="^[A-Z]{2}$")


@app.get("/api/discover/screen")
async def screen_discovery(
    region: str = country,
    mood: Literal["Happy", "Sad", "Angry", "Fearful", "Surprised", "Disgusted", "Neutral", "Uncertain"] = "Uncertain",
    mode: Literal["Match", "Change", "Surprise"] = "Match",
    kind: Literal["movie", "tv", "all"] = "all",
    genre: Literal["", "Comedy", "Drama", "Animation", "Family"] = "",
    minutes: int = Query(0, ge=0, le=999),
    page: int = Query(1, ge=1, le=5),
):
    return await discover_tmdb(fetch, secret("TMDB_TOKEN"), mood, mode, region, kind, genre, minutes, page)


@app.get("/api/screen/{kind}/{number}")
async def screen(kind: str, number: int, region: str = country):
    if kind not in ("movie", "tv"):
        raise HTTPException(404)
    d = await fetch(
        f"https://api.themoviedb.org/3/{kind}/{number}",
        {"append_to_response": "watch/providers,videos,release_dates,content_ratings"},
        {"Authorization": "Bearer " + secret("TMDB_TOKEN")},
    )
    watch = d.get("watch/providers", {}).get("results", {}).get(region, {})
    providers = [
        f"{p['provider_name']} · {label}"
        for mode, label in [
            ("flatrate", "subscription"),
            ("free", "free"),
            ("ads", "ads"),
            ("buy", "purchase"),
            ("rent", "rental"),
        ]
        for p in watch.get(mode, [])
    ]
    certs = [
        r.get("rating")
        for r in d.get("content_ratings", {}).get("results", [])
        if r["iso_3166_1"] == region
    ] + [
        s.get("certification")
        for r in d.get("release_dates", {}).get("results", [])
        if r["iso_3166_1"] == region
        for s in r["release_dates"]
    ]
    return dict(
        art=(
            "https://image.tmdb.org/t/p/w500" + d["poster_path"]
            if d.get("poster_path")
            else ""
        ),
        rating=round(d["vote_average"], 1) if d.get("vote_count") else None,
        cert=next(filter(bool, certs), None),
        providers=providers,
        url=watch.get("link"),
        trailer=next(
            (
                "https://www.youtube.com/watch?v=" + v["key"]
                for v in d.get("videos", {}).get("results", [])
                if v["site"] == "YouTube"
                and v["type"] == "Trailer"
                and v.get("official")
            ),
            None,
        ),
        languages=[l["english_name"] for l in d.get("spoken_languages", [])],
        description=d.get("overview"),
    )


musicbrainz_limiter = MusicBrainzRateLimiter()


async def music_fetch(url, params, headers=None):
    if url == MUSICBRAINZ:
        return await musicbrainz_limiter.fetch(fetch, url, params, headers)
    return await fetch(url, params, headers)


@app.get("/api/discover/music")
async def music_discovery(
    region: str = country,
    mood: Literal["Happy", "Sad", "Angry", "Fearful", "Surprised", "Disgusted", "Neutral", "Uncertain"] = "Uncertain",
    mode: Literal["Match", "Change", "Surprise"] = "Match",
    style: Literal["", "Ambient", "Classical", "Jazz", "Piano", "Instrumental", "Soundtrack"] = "",
    minutes: int = Query(0, ge=0, le=999),
    page: int = Query(1, ge=1, le=5),
):
    try:
        return await discover_music(music_fetch, os.getenv("YOUTUBE_API_KEY", ""), mood, mode, region, style, minutes, page)
    except ValueError as exc:
        raise HTTPException(503, str(exc))


@app.get("/api/music")
async def music(term: str = Query(max_length=120), region: str = country):
    d = await fetch(
        "https://itunes.apple.com/search",
        dict(term=term, country=region, entity="song", explicit="No", limit=8),
    )
    return [
        dict(
            title=r["trackName"],
            artist=r["artistName"],
            album=r.get("collectionName"),
            genre=r.get("primaryGenreName"),
            seconds=round(r.get("trackTimeMillis", 0) / 1000),
            url=r["trackViewUrl"],
            art=r.get("artworkUrl100"),
        )
        for r in d["results"]
        if r.get("trackViewUrl")
        and r.get("trackExplicitness") in ("notExplicit", "cleaned")
    ]


@app.get("/api/events")
async def events(
    city: str = Query(min_length=2, max_length=70),
    region: str = country,
    km: int = Query(25, ge=1, le=200),
):
    from datetime import datetime, timezone

    d = await fetch(
        "https://app.ticketmaster.com/discovery/v2/events.json",
        dict(
            apikey=secret("TICKETMASTER_KEY"),
            city=city,
            countryCode=region,
            classificationName="Family",
            radius=km,
            unit="km",
            sort="date,asc",
            startDateTime=datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:00Z"),
        ),
    )
    return [
        dict(
            title=e["name"],
            url=e["url"],
            date=e["dates"]["start"].get("localDate"),
            time=e["dates"]["start"].get("localTime"),
            venue=next(
                (v.get("name") for v in e.get("_embedded", {}).get("venues", [])), ""
            ),
        )
        for e in d.get("_embedded", {}).get("events", [])
        if not e.get("ageRestrictions", {}).get("legalAgeEnforced")
        and e["dates"]["status"]["code"] == "onsale"
    ]


class SignalText(BaseModel):
    text: str = Field(min_length=1, max_length=480)


@app.get("/api/signals/status")
async def signal_status():
    return {kind: installed(kind) for kind in ("text", "voice")}


@app.post("/api/signals/text")
async def analyze_text(body: SignalText):
    return await run_in_threadpool(text_signal, body.text)


class ChatTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=900)


class ChatRequest(BaseModel):
    question: str = Field(min_length=1, max_length=900)
    history: list[ChatTurn] = Field(default_factory=list, max_length=8)
    hosted_history: list[ChatTurn] = Field(default_factory=list, max_length=8)
    mode: Literal["local", "hosted", "auto", "basic"] = "local"
    hosted_consent: bool = False
    allow_actions: bool = False


@app.get("/api/chat/status")
async def chat_status():
    # The credentials, host and model stay on the server.
    return {"hosted_configured": hosted_config() is not None}


async def while_connected(request: Request, operation):
    """Cancel an upstream HTTP request if the browser abandons it."""
    task = asyncio.create_task(operation)
    try:
        while not task.done():
            done, _ = await asyncio.wait({task}, timeout=0.15)
            if done:
                break
            if await request.is_disconnected():
                raise HTTPException(499, "Request cancelled.")
        return await task
    finally:
        if not task.done():
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)


@app.post("/api/expression/prepare")
async def prepare_expression():
    started = time.perf_counter()
    try:
        await run_in_threadpool(warm_expression)
    except Exception as exc:
        raise HTTPException(503, "EmotiEffLib unavailable. Check optional expression setup.") from exc
    return {"elapsed_ms": round((time.perf_counter() - started) * 1000)}


@app.post("/api/whisper/prepare")
async def prepare_whisper():
    started = time.perf_counter()
    try:
        await run_in_threadpool(load_model, os.environ.get("WHISPER_MODEL_PATH", str(MODEL_PATH)))
    except Exception as exc:
        raise HTTPException(503, "Faster Whisper unavailable. Check optional dictation setup.") from exc
    return {"elapsed_ms": round((time.perf_counter() - started) * 1000)}


@app.post("/api/chat/prepare")
async def prepare_chat(request: Request):
    started = time.perf_counter()
    try:
        data = await while_connected(request, asyncio.wait_for(warm_chat(), 35))
        return {**data, "elapsed_ms": round((time.perf_counter() - started) * 1000)}
    except httpx.HTTPStatusError as exc:
        if exc.response.status_code == 404:
            raise HTTPException(503, f"Local model missing. Run ollama pull {requested_model()}.") from exc
        raise HTTPException(503, "Local AI unavailable. Check Ollama setup.") from exc
    except (httpx.HTTPError, TimeoutError, ValueError) as exc:
        raise HTTPException(503, "Local AI could not be prepared. Check Ollama setup.") from exc


@app.post("/api/chat")
async def local_chat(request: Request, body: ChatRequest):
    started = time.perf_counter()
    if body.mode == "basic":
        raise HTTPException(400, "General Q&A is disabled in basic mode.")
    if body.mode in ("local", "auto"):
        can_fallback = body.mode == "auto" and body.hosted_consent and hosted_config() is not None
        try:
            operation = (chat_answer(body.question, body.history, allow_actions=True)
                         if body.mode == "local" and body.allow_actions
                         else chat_answer(body.question, body.history))
            answer = await while_connected(request, asyncio.wait_for(operation, 12 if can_fallback else 35))
            result = {"answer": answer.answer, "source": "local", "model": answer.model,
                      "elapsed_ms": round((time.perf_counter() - started) * 1000),
                      "timing": answer.timing}
            if body.mode == "local" and body.allow_actions and answer.action is not None:
                result["action"] = answer.action
            return result
        except (httpx.HTTPError, ValueError, TimeoutError) as exc:
            if not can_fallback:
                if isinstance(exc, (TimeoutError, httpx.TimeoutException)):
                    detail = "Local model took too long to answer. Try again after it warms up."
                elif isinstance(exc, IncompleteAnswer):
                    detail = "Local model did not finish a usable answer. Try a shorter question."
                elif isinstance(exc, httpx.HTTPStatusError) and exc.response.status_code == 404:
                    detail = f"Local model missing. Run ollama pull {requested_model()}, then try again."
                else:
                    detail = "Local Q&A model unavailable. Check Ollama setup."
                raise HTTPException(503, detail) from exc
    if not body.hosted_consent:
        raise HTTPException(403, "Enable hosted text sharing before using hosted Q&A.")
    if hosted_config() is None:
        raise HTTPException(503, "Hosted Q&A is not configured on this server.")
    try:
        # Local app and Q&A history is intentionally never used in a hosted request.
        answer = await while_connected(request, asyncio.wait_for(hosted_answer(body.question, body.hosted_history), 30))
        return {"answer": answer, "source": "hosted",
                "elapsed_ms": round((time.perf_counter() - started) * 1000)}
    except (httpx.HTTPError, ValueError, TimeoutError):
        raise HTTPException(503, "Hosted Q&A unavailable. Basic commands still work.")


class VoiceSettings(BaseModel):
    voice: Literal["af_heart", "af_sarah", "am_michael", "bf_emma", "bm_george"] = "af_heart"
    speed: float = Field(default=1.0, ge=0.7, le=1.3)


class SpeechRequest(VoiceSettings):
    text: str = Field(min_length=1, max_length=900)


@app.post("/api/tts/prepare")
async def prepare_tts(body: VoiceSettings):
    started = time.perf_counter()
    try:
        # A fixed short phrase initializes the model and phonemizer.
        # No microphone access, user text or audio playback.
        await run_in_threadpool(synthesize, "Ready.", body.voice, body.speed)
    except Exception as exc:
        raise HTTPException(503, "Kokoro unavailable. Check the optional voice setup.") from exc
    return {"elapsed_ms": round((time.perf_counter() - started) * 1000)}


@app.post("/api/tts")
async def speak(request: Request, body: SpeechRequest):
    parts = iter(speech_chunks(body.text))
    first = next(parts, None)
    if first is None:
        raise HTTPException(422, "Enter some text.")
    # Synthesize the first segment before sending headers so missing models
    # and dependency failures can trigger a clean browser-voice fallback.
    try:
        samples = await run_in_threadpool(synthesize, first, body.voice, body.speed)
    except Exception as exc:
        raise HTTPException(503, "Kokoro unavailable. Check the optional voice setup.") from exc

    async def stream():
        yield samples
        for part in parts:
            if await request.is_disconnected():
                break
            yield await run_in_threadpool(synthesize, part, body.voice, body.speed)

    return StreamingResponse(stream(), media_type="application/octet-stream",
                             headers={"X-PCM-Sample-Rate": str(SAMPLE_RATE)})


app.websocket("/api/voice")(voice_socket)

app.mount("/", StaticFiles(directory="dist", html=True, check_dir=False))
