import { useEffect, useState } from "react";
import type { Pref } from "./core.ts";
import { RecommendationArtwork } from "./RecommendationArtwork.tsx";
export async function get(path: string) {
  const r = await fetch("/api/" + path, { signal: AbortSignal.timeout(12000) });
  const d = await r.json();
  if (!r.ok)
    throw Error(
      typeof d.detail === "string" ? d.detail : "Check your search and region.",
    );
  return d;
}
export function Online({
  music,
  p,
  initial,
}: {
  music: boolean;
  p: Pref;
  initial: string;
}) {
  const [query, change] = useState(initial),
    [results, set] = useState<any[]>([]),
    [msg, say] = useState(""),
    [km, radius] = useState(25);
  useEffect(() => {
    change(initial);
    set([]);
    say("");
  }, [initial, music, p.region]);
  async function search() {
    say("Looking up…");
    set([]);
    try {
      const list = await get(
        (music ? "music?term=" : "events?city=") +
          encodeURIComponent(query) +
          "&region=" +
          p.region +
          "&km=" +
          km,
      );
      set(list);
      say(list.length ? "" : "No listings returned.");
    } catch (e) {
      say(String(e));
    }
  }
  return (
    <div className="panel">
      <h3>
        {music ? "Apple music search" : "Upcoming family events · Ticketmaster"}
      </h3>
      <p>
        {music
          ? "Search for a song, album or artist. Open the provider for playback."
          : "City search with requested radius. Coverage varies. Verify distance, admission and age requirements with the venue."}
      </p>
      <div className="row controls">
        <input
          placeholder={music ? "Artist or track" : "City"}
          value={query}
          onChange={(e) => change(e.target.value)}
        />
        {!music && (
          <label>
            Within{" "}
            <select value={km} onChange={(e) => radius(+e.target.value)}>
              {[5, 10, 25, 50, 100].map((n) => (
                <option value={n} key={n}>
                  {n} km
                </option>
              ))}
            </select>
          </label>
        )}
        <button
          disabled={query.trim().length < 2 || msg === "Looking up…"}
          onClick={search}
        >
          Search in {p.region}
        </button>
      </div>
      {msg && <p role="status">{msg}</p>}
      {results.map((r, i) => (
        <a
          className="result compact-result"
          key={i}
          href={r.url}
          target="_blank"
          rel="noreferrer"
        >
          <RecommendationArtwork src={r.art} kind={music ? "music" : "activity"} />
          <span>
            {r.title}
            <br />
            {music
              ? [
                  r.artist,
                  r.album,
                  r.genre,
                  r.seconds + " s",
                  "Open in Apple Music",
                ].join(" · ")
              : [r.venue, r.date, r.time].join(" · ")}
          </span>
        </a>
      ))}
    </div>
  );
}
