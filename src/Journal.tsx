import { colors, type Feedback, items, moods } from "./core.ts";
import { useState } from "react";
import { Download, Trash2, BookOpen, Plus, CalendarDays } from "lucide-react";
import { MoodGraph } from "./MoodGraph.tsx";
import type { MoodEntry } from "./moodHistory.ts";
import { journalBuckets, journalEntries, journalGroups, journalSummary, localDateKey, type JournalSource } from "./journalView.ts";
export type Entry = MoodEntry;

export function Journal({ entries, set, feedback, enabled, toggle, current, currentSource, onLog }: {
  entries: Entry[];
  set: (e: Entry[]) => void;
  feedback: Feedback;
  enabled: boolean;
  toggle: () => void;
  current: string;
  currentSource: string;
  onLog: () => void;
}) {
  const [period, periodSet] = useState(7);
  const [date, choose] = useState("");
  const [source, setSource] = useState<JournalSource>("all");
  const buckets = journalBuckets(period, date);
  const shown = journalEntries(entries, buckets, source);
  const summary = journalSummary(shown);
  const groups = journalGroups(shown);
  const feedbackItems = items.filter(i => feedback[i.id]);
  function update(e: Entry, change: Partial<Entry>) {
    set(entries.map(x => x === e ? {...x, ...change} : x));
  }
  return (
    <div className="journal-layout">
      <section className="panel journal-controls" aria-label="Journal controls">
        <div className="journal-controls-main">
          <div>
            <h2><BookOpen /> Journal logging</h2>
            <p>{enabled ? "Logging enabled" : "Logging off"} · Stored only in this browser.</p>
          </div>
          <div className="row">
            <button className={enabled ? "" : "primary"} onClick={toggle}>{enabled ? "Stop journaling" : "Enable journal"}</button>
            <button disabled={!enabled || current === "Uncertain"} onClick={onLog}>
              <Plus /> Log current {currentSource === "camera" ? "estimate" : "mood"} · {current}
            </button>
          </div>
        </div>
        <small>Optional: records manual check-ins, self-reported moods and camera estimates. Never a diagnosis.</small>
        <div className="journal-filters">
          <label>Time period
            <select aria-label="Period" value={period} onChange={e => {choose(""); periodSet(+e.target.value);}}>
              <option value={1}>Today</option>
              <option value={7}>Last 7 days</option>
              <option value={30}>Last 30 days</option>
            </select>
          </label>
          <label>Specific date
            <input aria-label="Calendar" type="date" value={date} max={localDateKey(Date.now())} onChange={e => choose(e.target.value)} />
          </label>
          {date && <button onClick={() => choose("")}>Clear date</button>}
          <label>Source
            <select aria-label="Source filter" value={source} onChange={e => setSource(e.target.value as JournalSource)}>
              <option value="all">All check-ins</option>
              <option value="reported">User-reported or corrected</option>
              <option value="estimated">Camera estimates</option>
            </select>
          </label>
          <div className="row journal-data-actions">
            <a className="journal-export" href={"data:application/json;charset=utf-8," + encodeURIComponent(JSON.stringify({entries, feedback}))} download="journal.json"><Download /> Export JSON</a>
            <button disabled={!entries.length} onClick={() => confirm("Permanently remove all journal entries?") && set([])}><Trash2 /> Clear entries</button>
          </div>
        </div>
      </section>
      <div className="journal-overview">
        <section className="panel journal-chart">
          <div className="journal-summary" aria-label="Check-in counts in selected period">
            {[
              ["Check-ins",summary.total],
              ["User-reported / corrected",summary.reported],
              ["Camera estimates",summary.estimated],
              ["Days with entries",summary.days],
            ].map(([label, value]) => <div key={label}><b>{value}</b><small>{label}</small></div>)}
          </div>
          <MoodGraph entries={shown} buckets={buckets} />
        </section>
        <section className="panel journal-distribution">
          <h2>Mood distribution</h2>
          <p>Number of check-ins in this period.</p>
          {summary.total ? summary.counts.filter(c => c.count).map(({mood,count}) => (
            <div className="journal-count" key={mood}>
              <div><span>{mood}</span><b>{count}</b></div>
              <progress max={summary.total} value={count} aria-label={mood + " check-in count"} style={{accentColor: colors[mood as keyof typeof colors]}} />
            </div>
          )) : <p className="journal-empty">No recorded moods in the selected period.</p>}
        </section>
      </div>
      <section className="journal-timeline" aria-label="Journal timeline">
        <h2>Timeline <small>{shown.length} check-ins</small></h2>
        {!shown.length && <div className="panel journal-empty"><CalendarDays /> No matching entries.</div>}
        {groups.map(([key, group]) => <section className="journal-day" key={key}>
          <h3>{new Date(group[0].date).toLocaleDateString(undefined,{weekday:"long",month:"long",day:"numeric",year:"numeric"})}</h3>
          <div className="panel journal-day-entries">
            {group.map((e,index) => <div className="journal-entry" key={e.date + ":" + index}>
              <div className="journal-entry-time">
                <b>{new Date(e.date).toLocaleTimeString(undefined,{hour:"2-digit",minute:"2-digit"})}</b>
                <small>{e.source}</small>
              </div>
              <label> Mood
                <select aria-label="Correct mood" value={e.mood} onChange={a => update(e,{mood:a.target.value,source:"Corrected"})}>
                  {moods.map(m => <option key={m}>{m}</option>)}
                </select>
              </label>
              <label>Note
                <input aria-label="Personal note" placeholder="Personal note" value={e.note} onChange={a => update(e,{note:a.target.value})} />
              </label>
              <button className="journal-delete" onClick={() => set(entries.filter(x => x !== e))}><Trash2 /> Delete</button>
            </div>)}
          </div>
        </section>)}
      </section>
      <section className="panel journal-feedback">
        <h2>Recommendation feedback</h2>
        {feedbackItems.length ? feedbackItems.map(i => <div className="feedback-row" key={i.id}><span>{i.title}</span><small>{feedback[i.id].hide ? "Hidden" : feedback[i.id].vote === 1 ? "Liked" : feedback[i.id].vote === -1 ? "Disliked" : feedback[i.id].save ? "Saved" : "Cleared"}</small></div>) : <p>No recommendation feedback yet.</p>}
      </section>
    </div>
  );
}
