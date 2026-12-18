"""Bounded TMDB discovery with conservative regional suitability checks."""
import asyncio
import re
from itertools import zip_longest

BASE = "https://api.themoviedb.org/3/"
# Map expression context to broad genres, never claim a film changes feelings.
GENRES = {
    "Happy": "35|16|10751",
    "Sad": "18|10751",
    "Angry": "35|10751",
    "Fearful": "16|10751",
    "Disgusted": "35|16",
    "Surprised": "16|10751",
    "Neutral": "35|18|10751",
}
EXPLICIT_GENRES = {"Comedy": "35", "Drama": "18", "Animation": "16", "Family": "10751"}
# Unknown or mature regional classifications are excluded from online discovery.
SAFE = {"IN": {"U", "UA", "U/A", "UA 7+", "UA 13+", "U/A 7+", "U/A 13+"},
        "US": {"G", "PG", "PG-13", "TV-Y", "TV-Y7", "TV-G", "TV-PG"},
        "GB": {"U", "PG", "12", "12A"}}


def region_certs(d, region):
    return [str(r.get("rating", "")).strip().upper()
            for r in d.get("content_ratings", {}).get("results", []) if r.get("iso_3166_1") == region] + [
        str(s.get("certification", "")).strip().upper()
        for r in d.get("release_dates", {}).get("results", []) if r.get("iso_3166_1") == region
        for s in r.get("release_dates", [])]


def card(d, kind, region, minutes):
    certs = [c for c in region_certs(d, region) if c]
    if d.get("adult") is not False or not certs or any(c not in SAFE.get(region, set()) for c in certs):
        return None
    title = d.get("title") if kind == "movie" else d.get("name")
    if not isinstance(title, str) or not title.strip() or not isinstance(d.get("id"), int):
        return None
    runtimes = [d.get("runtime")] if kind == "movie" else d.get("episode_run_time", [])
    known = [r for r in runtimes if isinstance(r, int) and r > 0]
    runtime = max(known, default=None)
    if minutes and (not runtime or runtime > minutes):
        return None
    watch = d.get("watch/providers", {}).get("results", {}).get(region, {})
    providers = [f"{p['provider_name']} · {label}"
                 for mode, label in (("flatrate", "subscription"), ("free", "free"), ("ads", "ads"), ("buy", "purchase"), ("rent", "rental"))
                 for p in watch.get(mode, []) if p.get("provider_name")]
    tmdb = f"https://www.themoviedb.org/{kind}/{d['id']}"
    listing = watch.get("link") if providers else None
    if not isinstance(listing, str) or not listing.startswith("https://www.themoviedb.org/"):
        listing = None
    poster = d.get("poster_path") or ""
    date = d.get("release_date") if kind == "movie" else d.get("first_air_date")
    return {"id": d["id"], "kind": kind, "title": title, "year": (date or "")[:4],
            "genres": [g["name"] for g in d.get("genres", []) if g.get("name")],
            "runtime": runtime, "cert": certs[0], "rating": d.get("vote_average") if d.get("vote_count") else None,
            "poster": "https://image.tmdb.org/t/p/w500" + poster if re.fullmatch(r"/[\w.-]+", poster) else "",
            "tmdb": tmdb, "providers": providers, "watch": listing}


async def discover(fetch, token, mood, mode, region, kind, genre, minutes, page=1):
    if region not in SAFE:
        return {"items": [], "reason": "Regional age classifications are not supported for this region yet."}
    headers = {"Authorization": "Bearer " + token}
    # Shared genres work for both film and TV. Explicit requests take priority.
    selected = EXPLICIT_GENRES.get(genre) or (GENRES.get(mood) if mode != "Surprise" else None) or "35|16|10751|18"
    kinds = ("movie", "tv") if kind == "all" else (kind,)
    params = {"include_adult": "false", "sort_by": "popularity.desc",
              "with_genres": selected, "vote_count.gte": 20, "page": page}
    if minutes:
        params["with_runtime.lte"] = minutes
    batches = await asyncio.gather(*(fetch(BASE + "discover/" + k, dict(params, **({"region": region} if k == "movie" else {})), headers) for k in kinds))
    groups = [[(k, item["id"]) for item in batch.get("results", [])[:12 if len(kinds)==1 else 8]
               if item.get("adult") is False and isinstance(item.get("id"), int)]
              for k, batch in zip(kinds, batches)]
    candidates = [item for row in zip_longest(*groups) for item in row if item is not None]
    sem = asyncio.Semaphore(6)
    async def detail(k, i):
        async with sem:
            d = await fetch(BASE + f"{k}/{i}", {"append_to_response": "watch/providers,release_dates,content_ratings"}, headers)
            return card(d, k, region, minutes)
    results = await asyncio.gather(*(detail(k,i) for k,i in candidates), return_exceptions=True)
    cards = [r for r in results if isinstance(r, dict)]
    return {"items": cards[:8], "reason": ("Some detail lookups failed; only verified results are shown." if any(isinstance(r, Exception) for r in results) else "")}
