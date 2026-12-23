"""MusicBrainz discovery, clean catalogue checks and optional YouTube matching."""
import asyncio
import re
import time
import unicodedata
from urllib.parse import urlsplit

MUSICBRAINZ = "https://musicbrainz.org/ws/2/recording"
MB_HEADERS = {"User-Agent": "MoodCompanion/1.0 (https://github.com/Vinayk9r9/Mood-Companion-reworked)"}
APPLE = "https://itunes.apple.com/search"
YOUTUBE = "https://www.googleapis.com/youtube/v3/"
# Small, deterministic sets for variety. A named style always wins.
TAGS = {
    "Happy": ("jazz", "funk", "pop"),
    "Sad": ("piano", "acoustic", "soundtrack"),
    "Angry": ("ambient", "instrumental", "piano"),
    "Fearful": ("classical", "piano", "ambient"),
    "Disgusted": ("acoustic", "jazz", "instrumental"),
    "Surprised": ("soundtrack", "electronic", "funk"),
    "Neutral": ("instrumental", "jazz", "classical"),
    "Uncertain": ("instrumental", "acoustic", "soundtrack"),
}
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


class MusicBrainzRateLimiter:
    """Serialize MusicBrainz requests in the local, single-worker server."""
    def __init__(self):
        self.lock = asyncio.Lock()
        self.next_start = 0.0

    async def fetch(self, fetch, url, params, headers):
        async with self.lock:
            await asyncio.sleep(max(0, self.next_start - time.monotonic()))
            self.next_start = time.monotonic() + 1.05
            return await fetch(url, params, headers)


def recording_candidate(row):
    identifier = row.get("id", "")
    title = row.get("title")
    credits = row.get("artist-credit") or []
    if not isinstance(identifier, str) or not re.fullmatch(r"[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}", identifier):
        return None
    if not isinstance(title, str) or not title.strip() or not isinstance(credits, list):
        return None
    if not all(isinstance(credit, dict) and isinstance(credit.get("name"), str) for credit in credits):
        return None
    artist = "".join(credit["name"] + str(credit.get("joinphrase") or "") for credit in credits).strip()
    if not artist:
        return None
    return {"title": title, "artist": artist, "musicbrainz": "https://musicbrainz.org/recording/" + identifier}


def apple_match(track, rows, minutes):
    title, artist = track["title"], track["artist"]
    for row in rows:
        if row.get("trackExplicitness") != "notExplicit":
            continue
        if normalized(row.get("trackName", "")) != normalized(title) or normalized(row.get("artistName", "")) != normalized(artist):
            continue
        duration = row.get("trackTimeMillis")
        if not isinstance(duration, (int, float)) or not 0 < duration < 86400000:
            continue
        seconds = round(duration / 1000)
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


async def discover_music(fetch, youtube_key, mood, mode, region, style, minutes, page=1):
    choices = TAGS.get(mood, TAGS["Uncertain"]) if mode != "Surprise" else TAGS["Uncertain"]
    tag = STYLES.get(style) or choices[(page - 1) % len(choices)]
    reasons = []
    try:
        result = await fetch(MUSICBRAINZ, {"query": f'tag:"{tag}" AND status:official',
                            "limit": 20, "offset": (page - 1) * 20, "fmt": "json"}, MB_HEADERS)
        if "error" in result:
            raise ValueError("MusicBrainz returned an error")
    except Exception:
        result = {}
        reasons.append("MusicBrainz unavailable.")
    candidates = []
    seen = set()
    for row in result.get("recordings", [])[:20]:
        track = recording_candidate(row)
        if not track:
            continue
        identity = (normalized(track["title"]), normalized(track["artist"]))
        if identity in seen:
            continue
        seen.add(identity)
        candidates.append(track)
        if len(candidates) >= 8:
            break

    sem = asyncio.Semaphore(4)
    async def verify(track):
        async with sem:
            data = await fetch(APPLE, {"term": (track["artist"] + " " + track["title"])[:120],
                                       "country": region, "entity": "song", "explicit": "No", "limit": 6})
            return apple_match(track, data.get("results", []), minutes)
    checks = await asyncio.gather(*(verify(t) for t in candidates), return_exceptions=True)
    items = [c for c in checks if isinstance(c, dict)][:5]
    if any(isinstance(c, Exception) for c in checks):
        reasons.append("Some catalogue verification requests failed.")
    # Recording tags can be sparse. Try another online source before offline.
    if not items:
        try:
            data = await fetch(APPLE, {"term": tag, "country": region, "entity": "song",
                                      "explicit": "No", "limit": 25})
            seen.clear()
            for row in data.get("results", []):
                title, artist = row.get("trackName"), row.get("artistName")
                if not isinstance(title, str) or not title.strip() or not isinstance(artist, str) or not artist.strip():
                    continue
                # Search results can be loose; require the style in genre, title or album metadata.
                if normalized(tag) not in normalized(" ".join(str(row.get(k) or "") for k in
                        ("primaryGenreName", "trackName", "collectionName"))):
                    continue
                identity = (normalized(title), normalized(artist))
                if identity in seen:
                    continue
                item = apple_match({"title": title, "artist": artist, "musicbrainz": None}, [row], minutes)
                if item:
                    seen.add(identity)
                    items.append(item)
            if items:
                offset = ((page - 1) * (5 if len(items) > 5 else 1)) % len(items)
                items = (items[offset:] + items[:offset])[:5]
            if items:
                reasons.append("Showing Apple catalogue search because no matching MusicBrainz tracks were verified.")
        except Exception:
            reasons.append("Apple catalogue search unavailable.")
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
