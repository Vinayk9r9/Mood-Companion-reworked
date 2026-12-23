import { moods } from "./core.ts";

export type Signal = {
  status:
    "ok" | "uncertain" | "insufficient" | "unavailable" | "missing" | "busy";
  label?: string;
  score?: number;
  ms?: number;
};
export type SignalReview = {
  face: string;
  text?: Signal;
  voice?: Signal;
  proposal: string | null;
  agreement: "single" | "agree" | "conflict" | "none";
};

// Extract a personal clause only. Do not score titles, content requests, other
// people, quotations, negations or multi-emotion statements as self-reports.
export function personalClause(input: string) {
  const value = input.toLowerCase().replace(/’/g, "'").trim();
  if (
    value.length > 480 ||
    /["“”]|\b(?:they|she|he|friend|brother|sister|if|said|says|quote)\b/.test(
      value,
    )
  )
    return "";
  const first = value
    .split(
      /(?:[,.!;]+\s*|\s+(?:and|but)\s+|\s+)(?=(?:please |can you |could you )?(?:suggest|recommend|find|pick|give me|show me|play|i want|i'd like)\b)/,
    )[0]
    .trim();
  if (
    !/^(?:i(?:'m| am| feel| have been| had| just| got| was| really| can't believe)|my (?:day|week|morning|evening|mood))\b/.test(
      first,
    )
  )
    return "";
  if (
    /\?|\b(?:not|never|no|isn't|wasn't|don't|didn't|movie|song|music|film|story|show|play|want|looking for|and|but|or|yet|although)\b/.test(
      first,
    )
  )
    return "";
  return first;
}

export function fuse(
  face: string,
  text?: Signal,
  voice?: Signal,
): SignalReview {
  // The input face label has already passed Tracker smoothing and stability checks.
  const evidence = [text, voice].flatMap((s) =>
    s?.status === "ok" &&
    s.label &&
    moods.includes(s.label) &&
    s.label !== "Uncertain" &&
    typeof s.score === "number" &&
    s.score >= 0.65 &&
    s.score <= 1
      ? [s.label]
      : [],
  );
  if (face !== "Uncertain" && moods.includes(face)) evidence.push(face);
  const distinct = new Set(evidence);
  const agreement =
    distinct.size > 1
      ? "conflict"
      : !evidence.length
        ? "none"
        : evidence.length > 1
          ? "agree"
          : "single";
  const proposal =
    distinct.size === 1 && (face === "Uncertain" || evidence.length > 1)
      ? evidence[0]
      : null;
  return { face, text, voice, proposal, agreement };
}

export async function classifyClause(
  text: string,
  signal: AbortSignal,
): Promise<Signal> {
  try {
    const response = await fetch("/api/signals/text", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(2400)]),
    });
    if (response.ok) return await response.json();
  } catch {
    /* Optional models never block the normal command path on failure. */
  }
  return { status: "unavailable" };
}
