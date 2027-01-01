import type { CSSProperties } from "react";
import { colors, moods } from "./core.ts";
import type { MoodEntry } from "./moodHistory.ts";
import type { JournalBucket } from "./journalView.ts";

export function MoodGraph({ entries, buckets }: { entries: MoodEntry[]; buckets: JournalBucket[] }) {
  return (
    <section className="mood-graph-section" aria-label="Mood history graph">
      <h2>Mood history</h2>
      <div className="graph-legend">
        <span><i className="graph-mark graph-reported" aria-hidden="true" /> User-reported or corrected</span>
        <span><i className="graph-mark graph-estimated" aria-hidden="true" /> Camera estimate</span>
      </div>
      {!entries.length ? (
        <p className="journal-empty">No check-ins match this period. Change the filters or log a mood.</p>
      ) : <>
        <div className="mood-graph-scroll" tabIndex={0} role="region" aria-label="Scrollable mood chart">
          <table className="mood-calendar">
            <thead><tr>
              <th scope="col" className="mood-graph-label">Mood</th>
              {buckets.map(bucket => <th key={bucket.start} scope="col">{bucket.label}</th>)}
            </tr></thead>
            <tbody>
              {moods.map(mood => (
                <tr key={mood}>
                  <th scope="row" className="mood-graph-label">{mood}</th>
                  {buckets.map(bucket => {
                    const points = entries.filter(e => e.mood === mood && e.date >= bucket.start && e.date < bucket.end);
                    const reported = points.filter(e => e.source !== "Estimated");
                    const estimated = points.filter(e => e.source === "Estimated");
                    return <td key={bucket.start}>
                      <div className="graph-cell-marks" style={{"--mood-color": colors[mood as keyof typeof colors]} as CSSProperties}>
                        {[{points:reported, type:"reported"}, {points:estimated, type:"estimated"}].map(({points, type}) => points.length > 0 && (
                          <span key={type} role="img" className={"graph-mark graph-" + type}
                            aria-label={mood + ", " + [...new Set(points.map(e => e.source))].join(", ") + ", " + points.length + " check-ins, " + new Date(bucket.start).toLocaleString()}
                            title={mood + " · " + points.length + " " + (type === "estimated" ? "camera estimates" : "user-reported check-ins") + " · " + bucket.label}>
                            {points.length > 1 ? points.length : ""}
                          </span>
                        ))}
                      </div>
                    </td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <small>Counts are grouped into {buckets.length === 6 ? "four-hour intervals" : "calendar days"}. Camera estimates are not confirmed feelings.</small>
      </>}
    </section>
  );
}
