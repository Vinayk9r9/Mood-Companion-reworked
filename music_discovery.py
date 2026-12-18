"""Last.fm discovery, clean catalogue checks and optional YouTube matching."""
import asyncio
import re
import unicodedata
from urllib.parse import urlsplit

LASTFM = "https://ws.audioscrobbler.com/2.0/"
APPLE = "https://itunes.apple.com/search"
YOUTUBE = "https://www.googleapis.com/youtube/v3/"
TAGS = {"Happy": "jazz", "Sad": "piano", "Angry": "ambient", "Fearful": "classical",
        "Disgusted": "acoustic instrumental", "Surprised": "soundtrack", "Neutral": "instrumental"}
STYLES = {"Ambient": "ambient", "Classical": "classical", "Jazz": "jazz", "Piano": "piano", "Instrumental": "instrumental", "Soundtrack": "soundtrack"}


def normalized(s):
    text = unicodedata.normalize("NFKC", str(s)).casefold()
    return "".join(c for c in text if c.isalnum())


def safe_url(value, domains):
    try:
        p = urlsplit(value)
        return p.scheme == "https" and p.hostname in domains and not p.username and not p.password
    except (ValueError, TypeError):
        return False


def lastfm_url(value):
    if isinstance(value, str) and value.startswith("http://"):
        value = "https://" + value[7:]
    return value if safe_url(value, {"last.fm", "www.last.fm"}) else None


def apple_match(track, rows, minutes):
    title, artist = track["title"], track["artist"]
    for row in rows:
        if row.get("trackExplicitness") != "notExplicit":
            continue
        if normalized(row.get("trackName", "")) != normalized(title) or normalized(row.get("artistName", "")) != normalized(artist):
            continue
        seconds = round(row.get("trackTimeMillis", 0) / 1000)
        if seconds <= 0 or (minutes and seconds > minutes * 60):
            continue
        url = row.get("trackViewUrl")
        if not safe_url(url, {"music.apple.com", "itunes.apple.com"}):
            continue
        art = row.get("artworkUrl100")
        if not safe_url(art, {"is1-ssl.mzstatic.com", "is2-ssl.mzstatic.com", "is3-ssl.mzstatic.com", "is4-ssl.mzstatic.com", "is5-ssl.mzstatic.com"}):
            art = None
        return {**track, "apple": url, "seconds": seconds, "art": art, "youtube": None}
    return None


def video_matches(track, item, region):
    sn = item.get("snippet", {})
    detail = item.get("contentDetails", {})
    status = item.get("status", {})
    restrictions = detail.get("regionRestriction", {})
    rating = detail.get("contentRating", {})
    if (status.get("privacyStatus") != "public" or detail.get("licensedContent") is not True
        or rating.get("ytRating") == "ytAgeRestricted" or region in restrictions.get("blocked", [])
        or ("allowed" in restrictions and region not in restrictions["allowed"])
        or sn.get("categoryId") != "10"):
        return False
    name = normalized(sn.get("title", ""))
    channel = normalized(sn.get("channelTitle", ""))
    return (bool(normalized(track["title"])) and normalized(track["title"]) in name
            and bool(normalized(track["artist"])) and
            (normalized(track["artist"]) in name or normalized(track["artist"]) in channel)
            and not re.search(r"\b(explicit|uncensored)\b|18\+", sn.get("title", ""), re.I))


async def discover_music(fetch, last_key, youtube_key, mood, mode, region, style, minutes):
    tag = STYLES.get(style) or (TAGS.get(mood) if mode != "Surprise" else None) or "instrumental"
    result = await fetch(LASTFM, {"method": "tag.gettoptracks", "tag": tag, "limit": 10,
                                "api_key": last_key, "format": "json"})
    if "error" in result:
        raise ValueError("Last.fm unavailable. Check its API key or try later.")
    candidates = []
    seen = set()
    for track in (result.get("tracks") or result.get("toptracks") or {}).get("track", [])[:10]:
        title, artist = track.get("name"), (track.get("artist") or {}).get("name")
        url = lastfm_url(track.get("url"))
        if not isinstance(title, str) or not isinstance(artist, str) or not title.strip() or not artist.strip() or not url:
            continue
        identity = (normalized(title), normalized(artist))
        if identity in seen:
            continue
        seen.add(identity)
        candidates.append({"title": title, "artist": artist, "lastfm": url})
    sem = asyncio.Semaphore(5)
    async def verify(track):
        async with sem:
            data = await fetch(APPLE, {"term": (track["artist"] + " " + track["title"])[:120],
                                       "country": region, "entity": "song", "explicit": "No", "limit": 6})
            return apple_match(track, data.get("results", []), minutes)
    checks = await asyncio.gather(*(verify(t) for t in candidates), return_exceptions=True)
    items = [c for c in checks if isinstance(c, dict)][:5]
    reasons = []
    if any(isinstance(c, Exception) for c in checks):
        reasons.append("Some catalogue verification requests failed.")
    if youtube_key and items:
        # Limit expensive search requests per discovery and batch video verification.
        async def search(track):
            data = await fetch(YOUTUBE + "search", {"part": "snippet", "type": "video",
                "videoCategoryId": "10", "safeSearch": "strict", "regionCode": region,
                "q": (track["artist"] + " " + track["title"] + " official audio")[:160],
                "maxResults": 3, "key": youtube_key})
            return [item["id"]["videoId"] for item in data.get("items", [])
                    if re.fullmatch(r"[A-Za-z0-9_-]{11}", str(item.get("id", {}).get("videoId", "")))]
        try:
            # At most three searches; all remaining tracks retain verified catalogue links.
            searches = await asyncio.gather(*(search(t) for t in items[:3]), return_exceptions=True)
            ids = list(dict.fromkeys(i for group in searches if isinstance(group, list) for i in group))
            if ids:
                data = await fetch(YOUTUBE + "videos", {"part": "snippet,contentDetails,status",
                                   "id": ",".join(ids), "key": youtube_key})
                video_by_id = {v.get("id"): v for v in data.get("items", [])}
                for track, ids_for_track in zip(items, searches):
                    if isinstance(ids_for_track, list):
                        for i in ids_for_track:
                            if video_matches(track, video_by_id.get(i, {}), region):
                                track["youtube"] = "https://www.youtube.com/watch?v=" + i
                                break
            if any(isinstance(group, Exception) for group in searches):
                reasons.append("Some YouTube requests failed; catalogue links remain available.")
        except Exception:
            reasons.append("YouTube lookup unavailable; catalogue links remain available.")
    elif not youtube_key:
        reasons.append("YouTube API key not configured; catalogue links remain available.")
    if not items:
        reasons.append("No matching non-explicit catalogue tracks were found.")
    return {"items": items, "tag": tag, "reason": " ".join(reasons)}
