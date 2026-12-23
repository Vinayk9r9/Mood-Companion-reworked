import { useState } from "react";
import {
  engines,
  faceLabels,
  sample,
  summarize,
  type Comparison,
  type Sample,
} from "./expressionBench.ts";

const pct = (v: number | null) =>
  v === null ? "—" : Math.round(100 * v) + "%";

export function ExpressionBench({ comparison }: { comparison: Comparison }) {
  const [expected, select] = useState("Sad");
  const [samples, set] = useState<Sample[]>([]);
  const [used, mark] = useState<Comparison | null>(null);
  const result = sample(expected, comparison);
  const last = samples.at(-1);
  const reports = engines.map((engine) => ({
    engine,
    ...summarize(samples, engine),
  }));
  return (
    <section className="panel stack" aria-label="Expression benchmark">
      <h2>Compare expressions</h2>
      <p>
        Choose the expression you intend to show. Hold it, then count one frame.
        Both models use that frame. This checks expression labels, not how you
        feel.
      </p>
      <div className="row">
        <label>
          Expression to try
          <select value={expected} onChange={(e) => select(e.target.value)}>
            {faceLabels.map((label) => (
              <option key={label}>{label}</option>
            ))}
          </select>
        </label>
        <button
          className="primary"
          disabled={!result || comparison === used || samples.length >= 500}
          onClick={() => {
            if (result) {
              set((old) => [...old, result]);
              mark(comparison);
            }
          }}
        >
          Count frame
        </button>
        <button disabled={!last} onClick={() => set((old) => old.slice(0, -1))}>
          Undo last
        </button>
      </div>
      <small role="status">
        {last
          ? "Last target " +
            last.expected +
            " · MobileFaceNet " +
            last.mobilefacenet.label +
            " · EmotiEffLib " +
            last.emotiefflib.label
          : "Waiting for the first sample."}
      </small>
      {last && (
        <>
          <p>
            {samples.length} paired samples · {reports[0].labelsTested} of 7
            expressions tested. Macro F1 covers tested labels only.
          </p>
          <div className="bench-grid">
            {reports.map((r, i) => (
              <div key={r.engine}>
                <h3>{i ? "EmotiEffLib" : "MobileFaceNet"}</h3>
                <p>
                  Accuracy {pct(r.accuracy)} · Macro F1 {pct(r.macroF1)} ·
                  Median {r.medianMs?.toFixed(1)} ms
                </p>
                <table>
                  <thead>
                    <tr>
                      <th>Target</th>
                      <th>Count</th>
                      <th>Precision</th>
                      <th>Recall</th>
                      <th>F1</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.rows
                      .filter((x) => x.support || x.predicted)
                      .map((x) => (
                        <tr key={x.label}>
                          <th>{x.label}</th>
                          <td>{x.support}</td>
                          <td>{pct(x.precision)}</td>
                          <td>{pct(x.recall)}</td>
                          <td>{pct(x.f1)}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            ))}
          </div>
          <div className="row">
            <a
              download="expression-comparison.json"
              href={
                "data:application/json;charset=utf-8," +
                encodeURIComponent(JSON.stringify(reports, null, 2))
              }
            >
              Export metrics and confusion matrices
            </a>
            <button onClick={() => set([])}>Reset samples</button>
          </div>
        </>
      )}
      <small>
        Up to 500 samples in memory. Reloading clears them. No images are saved.
        The comparison uses raw top scores before calibration and smoothing.
      </small>
    </section>
  );
}
