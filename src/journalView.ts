import { moods } from "./core.ts";
import type { MoodEntry } from "./moodHistory.ts";

export type JournalSource = "all" | "reported" | "estimated";
export type JournalBucket = { start: number; end: number; label: string };
export function localDateKey(value: number) {
  const date = new Date(value);
  const pad = (n: number) => String(n).padStart(2, "0");
  return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate());
}
function localMidnight(value: number) {
  const date = new Date(value);
  date.setHours(0, 0, 0, 0);
  return date;
}
export function journalBuckets(period: number, selectedDate: string, now = Date.now()): JournalBucket[] {
  const today = localMidnight(now);
  const match = selectedDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const selected = match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : null;
  const start = selected && localDateKey(+selected) === selectedDate ? selected : today;
  const days = selected && localDateKey(+selected) === selectedDate ? 1 : [1, 7, 30].includes(period) ? period : 7;
  if (days === 1) {
    return Array.from({length: 6}, (_, i) => {
      const from = new Date(start);
      from.setHours(i * 4, 0, 0, 0);
      const to = new Date(start);
      to.setHours((i + 1) * 4, 0, 0, 0);
      return {start: +from, end: +to, label: from.toLocaleTimeString(undefined, {hour:"numeric"})};
    });
  }
  const first = new Date(start);
  first.setDate(first.getDate() - days + 1);
  return Array.from({length: days}, (_, i) => {
    const from = new Date(first);
    from.setDate(from.getDate() + i);
    const to = new Date(from);
    to.setDate(to.getDate() + 1);
    return {start: +from, end: +to, label: from.toLocaleDateString(undefined, {month:"short",day:"numeric"})};
  });
}

export function journalEntries(entries: MoodEntry[], buckets: JournalBucket[], source: JournalSource) {
  return entries.filter(e => Number.isFinite(e.date) && moods.includes(e.mood) &&
      e.date >= buckets[0].start && e.date < buckets[buckets.length - 1].end &&
      (source === "all" || (source === "estimated") === (e.source === "Estimated")))
    .sort((a,b) => b.date - a.date);
}
export function journalSummary(entries: MoodEntry[]) {
  const estimated = entries.filter(e => e.source === "Estimated").length;
  const counts = moods.map(mood => ({mood, count: entries.filter(e => e.mood === mood).length}));
  return {total: entries.length, estimated, reported: entries.length - estimated,
    days: new Set(entries.map(e => localDateKey(e.date))).size, counts};
}
export function journalGroups(entries: MoodEntry[]) {
  const groups = new Map<string, MoodEntry[]>();
  for (const e of entries) {
    const key = localDateKey(e.date);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(e);
  }
  return [...groups.entries()];
}
