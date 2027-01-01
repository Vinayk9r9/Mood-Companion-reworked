import { useEffect, useRef, useState } from "react";
import {
  catalogueMode,
  discoveryKey,
  nextDiscoveryPage,
  type DiscoveryState,
} from "./onlineState.ts";
import { RecommendationSkeleton } from "./TMDB.tsx";
import { RecommendationArtwork } from "./RecommendationArtwork.tsx";

export type MusicPick = {
  title: string;
  artist: string;
  seconds: number;
  art: string | null;
  musicbrainz: string | null;
  apple: string;
  youtube: string | null;
};
type MusicResult = { items: MusicPick[]; tag: string; reason: string };
const styles = [
  "Ambient",
  "Classical",
  "Jazz",
  "Piano",
  "Instrumental",
  "Soundtrack",
];

export function useMusicDiscovery({
  enabled,
  ready,
  region,
  mood,
  mode,
  minutes,
  visible,
  reconnect,
}: {
  enabled: boolean;
  ready: boolean;
  region: string;
  mood: string;
  mode: string;
  minutes: number;
  visible: boolean;
  reconnect: number;
}) {
  const [items, setItems] = useState<MusicPick[]>([]);
  const [note, setNote] = useState("");
  const [state, setState] = useState<DiscoveryState>("idle");
  const controller = useRef<AbortController | null>(null);
  const key = useRef("");
  const pages = useRef(new Map<string, number>());
  useEffect(() => {
    controller.current?.abort();
    controller.current = null;
    key.current = "";
    setItems([]);
    setNote("");
    setState("idle");
    return () => controller.current?.abort();
  }, [enabled, region, reconnect]);

  async function load(
    style: string,
    requestedMood: string,
    limit: number,
    signal?: AbortSignal,
  ) {
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    key.current = discoveryKey(region, requestedMood, mode, limit);
    const cancellation = signal
      ? AbortSignal.any([request.signal, signal])
      : request.signal;
    setItems([]);
    setNote("Discovering tracks from MusicBrainz…");
    setState("loading");
    try {
      if (navigator.onLine === false) throw Error("No internet connection.");
      const params = new URLSearchParams({
        region,
        mood: requestedMood,
        mode,
        style,
        minutes: String(limit),
        page: String(nextDiscoveryPage(pages.current, JSON.stringify([key.current, style]))),
      });
      const response = await fetch("/api/discover/music?" + params, {
        signal: AbortSignal.any([cancellation, AbortSignal.timeout(45000)]),
      });
      const result = await response.json();
      if (!response.ok)
        throw Error(
          typeof result.detail === "string"
            ? result.detail
            : "Unable to load music.",
        );
      const data: MusicResult = result;
      if (cancellation.aborted || controller.current !== request) return null;
      setItems(data.items);
      setState(data.items.length ? "ready" : "fallback");
      setNote(
        (mode === "Surprise"
          ? "General discovery"
          : "Recommendation context: " + requestedMood) +
          " · " +
          data.tag +
          " · " +
          data.items.length +
          " tracks" +
          (data.reason ? ". " + data.reason : "") +
          (data.items.length ? "" : " Showing offline fallback."),
      );
      return data.items;
    } catch (e) {
      if (cancellation.aborted || controller.current !== request) return null;
      setState("fallback");
      setNote(String(e) + " Showing offline fallback.");
      return [];
    } finally {
      if (controller.current === request && cancellation.aborted) {
        setState("fallback");
        setNote("Discovery cancelled. Showing offline fallback.");
      }
    }
  }
  useEffect(() => {
    if (
      enabled &&
      ready &&
      visible &&
      key.current !== discoveryKey(region, mood, mode, minutes)
    )
      void load("", mood, minutes);
  }, [enabled, ready, region, mood, mode, minutes, visible, reconnect]);

  return {
    items,
    note,
    busy: catalogueMode(enabled, state) === "loading",
    fallback: catalogueMode(enabled, state) === "offline",
    load,
  };
}

export function MusicDiscoveryPanel({
  items,
  note,
  busy,
  onLoad,
}: {
  items: MusicPick[];
  note: string;
  busy: boolean;
  onLoad: (style: string) => void;
}) {
  const [style, setStyle] = useState("");
  return (
    <section className="panel stack recommendation-discovery" aria-busy={busy}>
      <h2>Discover music · MusicBrainz</h2>
      <div className="row controls">
        <label>
          Style{" "}
          <select value={style} onChange={(e) => setStyle(e.target.value)}>
            <option value="">Based on mood</option>
            {styles.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <button disabled={busy} onClick={() => onLoad(style)}>
          {busy ? "Discovering…" : "Get online picks"}
        </button>
      </div>
      <p role="status">
        {note || "Discover tracks using the current recommendation mood."}
      </p>
      {busy ? (
        <RecommendationSkeleton testId="music-skeleton" />
      ) : (
        <div className="grid rec-grid">
          {items.map((item) => (
            <article className="rec-card music-card" key={item.musicbrainz || item.apple}>
              <RecommendationArtwork src={item.art} kind="music" />
              <div className="body">
                <h3>{item.title}</h3>
                <p>
                  {item.artist} · {Math.floor(item.seconds / 60)}:
                  {String(item.seconds % 60).padStart(2, "0")}
                </p>
                <div className="row rec-links">
                  <a href={item.apple} target="_blank" rel="noreferrer">
                    Apple Music
                  </a>
                  {item.musicbrainz && (
                    <a href={item.musicbrainz} target="_blank" rel="noreferrer">
                      MusicBrainz
                    </a>
                  )}
                  {item.youtube && (
                    <a href={item.youtube} target="_blank" rel="noreferrer">
                      YouTube match
                    </a>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
      <small>
        Discovery: MusicBrainz and Apple Music. Catalogue metadata: Apple Music.
        Optional video matches: YouTube. Availability may change.
      </small>
    </section>
  );
}
