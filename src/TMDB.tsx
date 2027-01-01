import { useState } from "react";
import { RecommendationArtwork } from "./RecommendationArtwork.tsx";
export type ScreenPick = {
  id: number;
  kind: "movie" | "tv";
  title: string;
  year: string;
  genres: string[];
  runtime: number | null;
  cert: string;
  rating: number | null;
  poster: string;
  tmdb: string;
  providers: string[];
  watch: string | null;
};
export type DiscoveryResult = { items: ScreenPick[]; reason: string };
export async function discoverScreen(
  params: Record<string, string | number>,
  signal?: AbortSignal,
): Promise<DiscoveryResult> {
  const query = new URLSearchParams(
    Object.entries(params).map(([k, v]) => [k, String(v)]),
  );
  const timeout = AbortSignal.timeout(30000);
  const response = await fetch("/api/discover/screen?" + query, {
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  const result = await response.json();
  if (!response.ok)
    throw Error(
      typeof result.detail === "string"
        ? result.detail
        : "Unable to load TMDB results.",
    );
  return result;
}
export function TMDBPanel({
  items,
  note,
  busy,
  region,
  onLoad,
}: {
  items: ScreenPick[];
  note: string;
  busy: boolean;
  region: string;
  onLoad: (kind: "all" | "movie" | "tv", genre: string) => void;
}) {
  const [kind, setKind] = useState<"all" | "movie" | "tv">("all");
  const [genre, setGenre] = useState("");
  return (
    <section className="panel stack recommendation-discovery screen-discovery" aria-busy={busy}>
      <h2>Discover movies & TV · TMDB</h2>
      <div className="row controls">
        <label>
          Type{" "}
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value as typeof kind)}
          >
            <option value="all">Movies and TV</option>
            <option value="movie">Movies</option>
            <option value="tv">TV shows</option>
          </select>
        </label>
        <label>
          Genre{" "}
          <select value={genre} onChange={(e) => setGenre(e.target.value)}>
            <option value="">Based on mood</option>
            {["Comedy", "Drama", "Animation", "Family"].map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>
        </label>
        <button disabled={busy} onClick={() => onLoad(kind, genre)}>
          {busy ? "Discovering…" : "Get online picks"}
        </button>
      </div>
      <p role="status">
        {note ||
          "Discover real titles using the current recommendation mood. Regional listings: " +
            region +
            "."}
      </p>
      {busy ? (
        <RecommendationSkeleton testId="tmdb-skeleton" screen />
      ) : (
        <div className="grid rec-grid screen-grid">
          {items.map((item) => (
            <article className="rec-card screen-card" key={item.kind + item.id}>
              <RecommendationArtwork src={item.poster} kind="screen" />
              <div className="body">
                <h3>{item.title}</h3>
                <small>
                  {item.kind === "tv" ? "TV" : "Movie"} ·{" "}
                  {item.year || "Year unknown"} · {item.cert}
                </small>
                <p>
                  {item.genres.join(" · ")}
                  {item.runtime
                    ? " · " +
                      item.runtime +
                      (item.kind === "tv" ? " min/episode" : " min")
                    : ""}
                </p>
                <p>
                  {item.rating != null &&
                    "TMDB " + item.rating.toFixed(1) + "/10 · "}
                  {item.providers.length
                    ? item.providers.join(", ")
                    : "No verified watch listing in " + region}
                </p>
                <a
                  href={item.watch || item.tmdb}
                  target="_blank"
                  rel="noreferrer"
                >
                  {item.watch ? "Watch listings" : "TMDB details"}
                </a>
              </div>
            </article>
          ))}
        </div>
      )}
      <small>
        Data: TMDB. Watch availability: JustWatch via TMDB. Listings may change.
      </small>
    </section>
  );
}

export function RecommendationSkeleton({ testId, screen = false }: { testId: string; screen?: boolean }) {
  return (
    <div className={screen ? "grid rec-grid screen-grid" : "grid rec-grid"} aria-hidden="true" data-testid={testId}>
      {Array.from({ length: 3 }, (_, i) => (
        <article className={screen ? "skeleton-card rec-card screen-card" : "skeleton-card rec-card"} key={i}>
          <div className={screen ? "skeleton rec-art screen-poster" : "skeleton rec-art square-art"} />
          <div className="body">
            <div className="skeleton skeleton-title" />
            <div className="skeleton skeleton-line" />
            <div className="skeleton skeleton-line short" />
          </div>
        </article>
      ))}
    </div>
  );
}
