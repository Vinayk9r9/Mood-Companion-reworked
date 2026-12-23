import { moods, type Scores } from "./core.ts";

export const faceLabels = moods.filter((m) => m !== "Uncertain");
export const engines = ["mobilefacenet", "emotiefflib"] as const;
export type Comparison = Record<string, { scores: Scores; ms: number }>;
type Trial = { label: string; ms: number };
export type Sample = {
  expected: string;
  mobilefacenet: Trial;
  emotiefflib: Trial;
};

// Only the requested expression, model decisions and timings survive the click.
export function sample(expected: string, results: Comparison): Sample | null {
  if (!faceLabels.includes(expected)) return null;
  function winner(engine: string) {
    const output = results[engine];
    if (!output || !Number.isFinite(output.ms) || output.ms < 0) return null;
    const rows = Object.entries(output.scores);
    if (
      !rows.length ||
      rows.some(
        ([k, v]) => !moods.includes(k) || !Number.isFinite(v) || v < 0 || v > 1,
      )
    )
      return null;
    const [label] = rows.sort((a, b) => b[1] - a[1])[0];
    return { label, ms: output.ms };
  }
  const mobilefacenet = winner("mobilefacenet"),
    emotiefflib = winner("emotiefflib");
  return mobilefacenet && emotiefflib
    ? { expected, mobilefacenet, emotiefflib }
    : null;
}

export function summarize(samples: Sample[], engine: (typeof engines)[number]) {
  const matrix = faceLabels.map(() => moods.map(() => 0));
  for (const s of samples)
    matrix[faceLabels.indexOf(s.expected)][moods.indexOf(s[engine].label)]++;
  const rows = faceLabels.map((label, i) => {
    const tp = matrix[i][i];
    const support = matrix[i].reduce((a, b) => a + b, 0);
    const predicted = matrix.reduce((sum, row) => sum + row[i], 0);
    return {
      label,
      support,
      predicted,
      correct: tp,
      precision: predicted ? tp / predicted : null,
      recall: support ? tp / support : null,
      f1: support ? (2 * tp) / (support + predicted) : null,
    };
  });
  const covered = rows.filter((r) => r.support);
  const times = samples.map((s) => s[engine].ms).sort((a, b) => a - b);
  const n = samples.length;
  return {
    samples: n,
    actual: faceLabels,
    predicted: moods,
    matrix,
    rows,
    accuracy: n ? rows.reduce((s, r) => s + r.correct, 0) / n : null,
    macroF1: covered.length
      ? covered.reduce((s, r) => s + (r.f1 ?? 0), 0) / covered.length
      : null,
    labelsTested: covered.length,
    medianMs: n
      ? (times[Math.floor((n - 1) / 2)] + times[Math.floor(n / 2)]) / 2
      : null,
    p95Ms: n ? times[Math.ceil(0.95 * n) - 1] : null,
  };
}
