import { colors, moods, type Feedback, items } from "./core.ts";
import { useState } from "react";
import { MoodGraph } from "./MoodGraph.tsx";
import type { MoodEntry } from "./moodHistory.ts";
export type Entry = MoodEntry;
const day = (d: number) =>
  new Date(d - new Date(d).getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
export function Journal({
  entries,
  set,
  feedback,
  enabled,
  toggle,
  current,
  currentSource,
  onLog,
}: {
  entries: Entry[];
  set: (e: Entry[]) => void;
  feedback: Feedback;
  enabled: boolean;
  toggle: () => void;
  current: string;
  currentSource: string;
  onLog: () => void;
}) {
  const [period, periodSet] = useState(7),
    [date, choose] = useState("");
  const shown = entries.filter((e) =>
    date ? day(e.date) === date : e.date > Date.now() - period * 86400000,
  );
  function update(e: Entry, change: Partial<Entry>) {
    set(entries.map((x) => (x === e ? { ...x, ...change } : x)));
  }
  return (
    <>
      <div className="panel">
        <div className="row">
          <button onClick={toggle}>
            {enabled ? "Stop journaling" : "Enable journal"}
          </button>
          <select
            aria-label="Period"
            value={period}
            onChange={(e) => {
              choose("");
              periodSet(+e.target.value);
            }}
          >
            {[1, 7, 30].map((n) => (
              <option key={n} value={n}>
                Last {n} days
              </option>
            ))}
          </select>
          <input
            aria-label="Calendar"
            type="date"
            value={date}
            onChange={(e) => choose(e.target.value)}
          />
          <a
            href={
              "data:application/json;charset=utf-8," +
              encodeURIComponent(JSON.stringify({ entries, feedback }))
            }
            download="journal.json"
          >
            Export JSON
          </a>
          <button
            onClick={() =>
              confirm("Permanently remove journal entries?") && set([])
            }
          >
            Clear entries
          </button>
        </div>
        <p>Optional. Saves manual check-ins, your self-reported moods and camera estimates on this browser only. Never a diagnosis.</p>
        <button disabled={!enabled || current === "Uncertain"} onClick={onLog}>
          Log current {currentSource === "camera" ? "estimate" : "mood"} · {current}
        </button>
        <MoodGraph entries={shown} />
        <h3>Mood counts in this period</h3>
        {moods.map((m) => {
          let n = shown.filter((e) => e.mood === m).length;
          return n ? (
            <div key={m} className="meter">
              {m}
              <progress
                style={{ accentColor: colors[m as keyof typeof colors] }}
                max={shown.length}
                value={n}
              />
              {n}
            </div>
          ) : null;
        })}
      </div>
      <h2>Timeline · {shown.length}</h2>
      {shown.map((e, index) => (
        <div className="row panel" key={e.date + ":" + index}>
          {new Date(e.date).toLocaleString()} · {e.source}
          <select
            aria-label="Correct mood"
            value={e.mood}
            onChange={(a) =>
              update(e, { mood: a.target.value, source: "Corrected" })
            }
          >
            {moods.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
          <input
            placeholder="Personal note"
            value={e.note}
            onChange={(a) => update(e, { note: a.target.value })}
          />
          <button onClick={() => set(entries.filter((x) => x !== e))}>
            Delete
          </button>
        </div>
      ))}
      <h2>Recommendation feedback</h2>
      {items
        .filter((i) => feedback[i.id])
        .map((i) => (
          <p key={i.id}>
            {i.title} ·{" "}
            {feedback[i.id].hide
              ? "Hidden"
              : feedback[i.id].vote === 1
                ? "Liked"
                : feedback[i.id].vote === -1
                  ? "Disliked"
                  : feedback[i.id].save
                    ? "Saved"
                    : "Cleared"}
          </p>
        ))}
    </>
  );
}
