import { useEffect, useState } from "react";
import type { Signal, SignalReview } from "./signals.ts";

export function SignalSetup() {
  const [status, set] = useState<{ text: boolean; voice: boolean }>();
  const [failed, fail] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/signals/status", { signal: controller.signal })
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then((data) => set(data))
      .catch(() => {
        if (!controller.signal.aborted) fail(true);
      });
    return () => controller.abort();
  }, []);
  return (
    <small>
      {status
        ? "Text model " +
          (status.text ? "installed" : "missing") +
          " · Voice model " +
          (status.voice ? "installed" : "missing")
        : failed
          ? "Local model status unavailable"
          : "Checking local models…"}
      {status && (!status.text || !status.voice) && (
        <>. See README for optional downloads.</>
      )}
    </small>
  );
}

function reading(s: Signal) {
  if (s.status === "ok")
    return (
      s.label +
      (typeof s.ms === "number" ? " · " + Math.round(s.ms) + " ms" : "")
    );
  return {
    missing: "Model missing",
    insufficient: "Too little clear speech",
    busy: "Busy",
    uncertain: "Uncertain",
    unavailable: "Unavailable",
  }[s.status];
}

export function ReviewPanel({
  review,
  accept,
  dismiss,
}: {
  review: SignalReview;
  accept: (mood: string) => void;
  dismiss: () => void;
}) {
  return (
    <section className="panel stack" aria-label="Mood check">
      <h2>Mood check</h2>
      <div className="row">
        {review.face !== "Uncertain" && <span>Camera · {review.face}</span>}
        {review.text && <span>Text · {reading(review.text)}</span>}
        {review.voice && <span>Voice · {reading(review.voice)}</span>}
      </div>
      <small>
        {review.agreement === "conflict"
          ? "These signals disagree. You can tell me how you feel."
          : review.proposal
            ? "This is a guess. Confirm to update your mood and get fresh picks."
            : "No new mood suggested. Your current settings still apply."}
      </small>
      <div className="row">
        {review.proposal && (
          <button className="primary" onClick={() => accept(review.proposal!)}>
            Use {review.proposal}
          </button>
        )}
        <button onClick={dismiss}>Dismiss mood check</button>
      </div>
    </section>
  );
}
