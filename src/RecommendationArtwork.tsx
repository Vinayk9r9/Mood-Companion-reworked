import { useState } from "react";
import { Clapperboard, Music, Compass } from "lucide-react";

export type ArtworkKind = "screen" | "music" | "activity";

/** Shared compact artwork frame, preserving each media type's natural aspect ratio. */
export function RecommendationArtwork({ src, kind }: {
  src?: string | null;
  kind: ArtworkKind;
}) {
  const [failed, setFailed] = useState("");
  const portrait = kind === "screen";
  const Icon = portrait ? Clapperboard : kind === "music" ? Music : Compass;
  return (
    <div className={portrait ? "rec-art screen-poster" : "rec-art square-art"}>
      {src && src !== failed ? (
        <img src={src} alt="" loading="lazy" width={200} height={portrait ? 300 : 200}
          onError={() => setFailed(src)} />
      ) : (
        <div className="poster-placeholder" aria-label={kind === "activity" ? undefined : "Artwork unavailable"}>
          <Icon aria-hidden="true" />
          {kind !== "activity" && <small>{portrait ? "No poster" : "No cover"}</small>}
        </div>
      )}
    </div>
  );
}
