import { colors, moods } from "./core.ts";
import { timeline, type MoodEntry } from "./moodHistory.ts";

export function MoodGraph({ entries }: { entries: MoodEntry[] }) {
  const points = timeline(entries);
  if (!points.length) return <p>No mood check-ins for this period. Enable journaling and log a mood to see your graph.</p>;
  return (
    <section className="mood-graph-section" aria-label="Mood history graph">
      <h3>Mood history</h3>
      <p className="muted">Latest {points.length} check-ins in recorded order — intervals are not evenly spaced. Hollow dots are camera estimates, not confirmed feelings.</p>
      <div className="mood-graph-scroll" tabIndex={0}>
        <div className="mood-graph" style={{ gridTemplateColumns: "100px repeat(" + points.length + ", minmax(28px, 1fr))" }}>
          {moods.map(mood => (
            <div className="mood-graph-row" key={mood}>
              <span className="mood-graph-label">{mood}</span>
              {points.map((entry, index) => (
                <div key={index} className="mood-graph-cell">
                  {entry.mood === mood && (
                    <span role="img" className={"mood-dot " + (entry.source === "Estimated" ? "estimated" : "")}
                      style={{color: colors[mood as keyof typeof colors]}}
                      aria-label={mood + ", " + entry.source + ", " + new Date(entry.date).toLocaleString()}
                      title={mood + " · " + entry.source + " · " + new Date(entry.date).toLocaleString()} />
                  )}
                </div>
              ))}
            </div>
          ))}
          <div className="mood-graph-row">
            <span className="mood-graph-label">Check-in</span>
            {points.map((entry, i) => <span key={i} className="mood-graph-tick" title={new Date(entry.date).toLocaleString()}>{i + 1}</span>)}
          </div>
        </div>
      </div>
      <small>{new Date(points[0].date).toLocaleString()} → {new Date(points[points.length - 1].date).toLocaleString()}</small>
    </section>
  );
}
