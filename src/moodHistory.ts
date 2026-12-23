import { moods, type Item } from "./core.ts";

export type MoodEntry = { date: number; mood: string; source: string; note: string };
export type MoodReport = { mood: string; request: string };
const aliases: Record<string, string> = {
  happy: "Happy", joyful: "Happy", glad: "Happy",
  sad: "Sad", unhappy: "Sad", down: "Sad",
  angry: "Angry", mad: "Angry", frustrated: "Angry",
  fearful: "Fearful", scared: "Fearful", afraid: "Fearful",
  surprised: "Surprised", disgusted: "Disgusted",
  neutral: "Neutral", okay: "Neutral", calm: "Neutral",
};
const labels = Object.keys(aliases).join("|");

// Only explicit first-person statements, or a bare mood in an active choice flow.
// No guesses from negation, other people's feelings, quotes or mixed moods.
export function parseMoodReport(input: string, awaitingChoice: boolean): MoodReport | null {
  const text = input.toLowerCase().replace(/’/g, "'").trim();
  const prefix = "(?:i(?:'m| am)(?: feeling)?|i feel|my mood is|my current mood is|set (?:my )?mood to)";
  const mood = "(?:really |very |a little |a bit )?(" + labels + ")(?: right now| now| today| at the moment)?";
  const suffix = "(?:[.!?,]*\\s*(?:(?:and|but|so)\\s+)?(?:(?:please|can you|could you)\\s+)?((?:recommend|suggest|find|pick|give me|show me|play|i want|i'd like)\\b.*))?[.!]*$";
  const match = text.match(new RegExp("^" + prefix + "\\s+" + mood + suffix))
    || (awaitingChoice ? text.match(new RegExp("^" + mood + "[.!]*$")) : null);
  if (match?.[2] && /^i(?: want|'d like)\b/.test(match[2]) && !/\b(?:something|movie|film|tv|show|music|song|activity|activities|comedy)\b/.test(match[2])) return null;
  return match ? { mood: aliases[match[1]], request: match[2]?.trim() || "" } : null;
}

// Opt-in, bounded storage. Do not repeatedly log identical estimates on a timer.
export function appendMood(entries: MoodEntry[], mood: string, source: string, date = Date.now()): MoodEntry[] {
  if (!moods.includes(mood) || mood === "Uncertain") return entries;
  const latest = entries[0];
  if (source === "Estimated" && latest && latest.mood === mood && latest.source === source && date - latest.date < 5 * 60_000) return entries;
  return [{ date, mood, source, note: "" }, ...entries].slice(0, 1000);
}

export function timeline(entries: MoodEntry[], max = 60): MoodEntry[] {
  return entries.filter(e => Number.isFinite(e.date) && moods.includes(e.mood))
    .sort((a, b) => a.date - b.date).slice(-max);
}

// Prioritize the actual mood match before the user's existing ranking preferences.
export function activityPicks<T extends Item>(ranked: T[], mood: string, mode: string): T[] {
  const options = ranked.filter(item => item.kind === "Activities");
  if (mode === "Surprise" || mood === "Uncertain") return options;
  return [...options.filter(item => item.mood.split(" ").includes(mood)),
    ...options.filter(item => !item.mood.split(" ").includes(mood))];
}
