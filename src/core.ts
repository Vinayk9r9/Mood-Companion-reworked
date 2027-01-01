export const colors = {
  Happy: "#ffc767",
  Sad: "#8abfff",
  Angry: "#f99791",
  Fearful: "#a8a4fc",
  Surprised: "#ffa36b",
  Disgusted: "#86d4aa",
  Neutral: "#beb6ff",
  Uncertain: "#bdc5ce",
};
export const moods = Object.keys(colors);
export type Scores = Record<string, number>;
// A camera reading is a tentative expression estimate, never a confirmed mood.
export function currentMood(manual: string, camera: boolean, live: string) {
  if (manual) return { name: manual, source: "manual" as const };
  if (camera && live !== "Uncertain")
    return { name: live, source: "camera" as const };
  return { name: "Uncertain", source: "none" as const };
}

export class Tracker {
  average: Scores = {};
  last = "";
  count = 0;
  baseline: Scores = {};
  clear() {
    this.average = {};
    this.count = 0;
    this.last = "";
  }
  update(raw: Scores) {
    for (let k in raw) {
      let v =
        raw[k] *
        Math.exp(
          (k === "Neutral" ? 0.35 : -1.4) *
            (k === "Neutral"
              ? Number(!!this.baseline.Neutral)
              : this.baseline[k] || 0),
        );
      this.average[k] = v * 0.4 + (this.average[k] ?? 0) * 0.6;
    }
    // Normalize the moving average, including the first observation.
    const total = Object.values(this.average).reduce((a, b) => a + b);
    for (let k in raw) this.average[k] /= total;
    const [a, b] = Object.keys(raw).sort(
      (a, b) => this.average[b] - this.average[a],
    );
    const next =
      this.average[a] >= 0.55 && this.average[a] - this.average[b] > 0.15
        ? a
        : "Uncertain";
    this.count = this.last === next ? this.count + 1 : 1;
    this.last = next;
    return this.count >= 4 ? next : "Uncertain";
  }
}
export type Item = {
  id: string;
  title: string;
  kind: string;
  genre: string;
  lang: string;
  min: number;
  mood: string;
  desc: string;
  year?: number;
  place?: string;
  cost?: string;
  when?: string;
  artist?: string;
};
export const items: Item[] = [];
function film(
  id: string,
  title: string,
  year: number,
  min: number,
  genre: string,
  mood: string,
  desc: string,
  lang = "English",
) {
  items.push({
    id,
    title,
    year,
    min,
    genre,
    mood,
    desc,
    lang,
    kind: id.startsWith("tv") ? "TV" : "Movies",
  });
}
film(
  "movie/508442",
  "Soul",
  2020,
  100,
  "Animation",
  "Neutral Sad",
  "A jazz pianist gets a second look at the small joys of everyday life.",
);
film(
  "movie/105",
  "Back to the Future",
  1985,
  116,
  "Adventure",
  "Surprised Happy",
  "A teenager needs a little help getting home from 1955.",
);
film(
  "movie/150540",
  "Inside Out",
  2015,
  95,
  "Animation",
  "Sad Angry Disgusted",
  "Five feelings navigate a difficult move together.",
);
film(
  "movie/8392",
  "My Neighbor Totoro",
  1988,
  86,
  "Fantasy",
  "Neutral Fearful",
  "Two sisters meet a forest spirit near their new home.",
  "Japanese",
);
film(
  "movie/116745",
  "The Secret Life of Walter Mitty",
  2013,
  114,
  "Adventure",
  "Surprised Neutral",
  "A daydreamer sets off in search of a missing photograph.",
);
film(
  "movie/297270",
  "Tinker Bell and the Legend of the NeverBeast",
  2014,
  76,
  "Fantasy",
  "Fearful Surprised",
  "Fawn befriends a misunderstood creature.",
);
film(
  "movie/313369",
  "La La Land",
  2016,
  128,
  "Musical",
  "Sad Happy",
  "Two artists balance ambition and affection in Los Angeles.",
);
film(
  "movie/260514",
  "Cars 3",
  2017,
  102,
  "Animation",
  "Angry Happy",
  "A veteran racer faces a new generation of rivals.",
);
film(
  "movie/260513",
  "Incredibles 2",
  2018,
  118,
  "Comedy",
  "Happy Angry",
  "A superpowered family takes on a change of roles.",
);
film(
  "movie/7508",
  "Like Stars on Earth",
  2007,
  165,
  "Drama",
  "Sad Neutral",
  "An art teacher helps a student find his strengths.",
  "Hindi",
);
film(
  "tv/82728",
  "Bluey",
  2018,
  7,
  "Comedy",
  "Happy Fearful",
  "A family turns ordinary moments into imaginative games.",
);
film(
  "tv/2298",
  "Avatar: The Last Airbender",
  2005,
  24,
  "Adventure",
  "Angry Surprised",
  "A young airbender and friends set out to restore balance.",
);
film(
  "tv/65495",
  "Planet Earth II",
  2016,
  50,
  "Nature",
  "Neutral Disgusted",
  "Explore remote habitats through wildlife photography.",
);
function song(
  title: string,
  artist: string,
  min: number,
  genre: string,
  mood: string,
  desc: string,
  lang = "Instrumental",
) {
  items.push({
    id: title,
    title,
    artist,
    min,
    genre,
    mood,
    desc,
    lang,
    kind: "Music",
  });
}
song(
  "A Walk",
  "Tycho",
  6,
  "Ambient",
  "Neutral Fearful",
  "Dive · a steady instrumental pulse for quiet focus.",
);
song(
  "Clair de lune",
  "Claude Debussy",
  6,
  "Classical",
  "Sad Neutral",
  "Suite bergamasque · soft piano for winding down.",
);
song(
  "Here Comes the Sun",
  "The Beatles",
  4,
  "Pop",
  "Happy Sad",
  "Abbey Road · acoustic pop with a bright finish.",
  "English",
);
song(
  "Fireflies",
  "Owl City",
  4,
  "Pop",
  "Surprised Happy",
  "Ocean Eyes · playful, layered synths.",
  "English",
);
song(
  "Ilahi",
  "Arijit Singh",
  4,
  "Pop",
  "Happy Surprised",
  "Yeh Jawaani Hai Deewani · a travel song.",
  "Hindi",
);
song(
  "Experience",
  "Ludovico Einaudi",
  6,
  "Classical",
  "Angry Sad",
  "In a Time Lapse · a gradual piano and strings crescendo.",
);
song(
  "Weightless",
  "Marconi Union",
  9,
  "Ambient",
  "Fearful Disgusted Angry",
  "Unhurried ambient textures for a pause.",
);
function activity(
  title: string,
  genre: string,
  min: number,
  mood: string,
  desc: string,
  when = "Anytime",
  place = "Indoor",
  cost = "Free",
) {
  items.push({
    id: title,
    title,
    genre,
    min,
    mood,
    desc,
    when,
    place,
    cost,
    lang: "",
    kind: "Activities",
  });
}
activity(
  "Sketch the skyline",
  "Creative",
  15,
  "Neutral Surprised",
  "Use a pencil and paper to trace the rooftops outside.",
  "Daylight",
);
activity(
  "One chapter away",
  "Reading",
  20,
  "Fearful Sad",
  "Pick up a familiar book and read a chapter.",
);
activity(
  "Puzzle break",
  "Gaming",
  10,
  "Angry Disgusted",
  "Try a crossword or a logic puzzle on paper.",
);
activity(
  "Focus sprint",
  "Study",
  25,
  "Neutral Angry",
  "Choose one small task, set a timer and silence notifications.",
);
activity(
  "Colour walk",
  "Outdoor",
  20,
  "Happy Neutral",
  "Take a familiar route and find five shades of one colour. Bring water.",
  "Daylight",
  "Outdoor",
);
activity(
  "Catch up with a friend",
  "Social",
  15,
  "Happy Sad",
  "Call someone you know and trade highlights from the day.",
);
activity(
  "Listen to the room",
  "Relaxation",
  5,
  "Fearful Angry",
  "Sit comfortably and notice three sounds around you.",
);
activity(
  "Three lines about today",
  "Journal",
  5,
  "Sad Disgusted Neutral",
  "Write one observation, one feeling and one wish in a notebook.",
  "Evening",
);
activity(
  "Visit a science museum",
  "Hobby",
  90,
  "Surprised Happy",
  "Check the museum website for admission and opening times before going.",
  "Daylight",
  "Indoor",
  "Paid",
);
export type Meta = {
  rating?: number;
  providers?: string[];
  languages?: string[];
  description?: string;
  cert?: string;
  art?: string;
  url?: string;
  trailer?: string;
};
export const defaults = {
  name: "",
  genres: "",
  language: "",
  subscriptions: "",
  region: "IN",
  city: "",
  light: false,
  adaptiveGradients: true,
  expressionEngine: "emotiefflib" as "emotiefflib" | "mobilefacenet",
  compareExpressions: false,
  history: false,
  foodSuggestions: false,
  textSignal: false,
  voiceSignal: false,
  online: false,
  wake: false,
  launchVoice: false,
  prepareOnLaunch: true,
  wakePhrase: "Hey Mood Companion",
  wakeSensitivity: "balanced",
  wakeEngine: "whisper",
  wakeChime: true,
  autoFinishDictation: true,
  wakeAlias: "",
  speak: false,
  ttsEngine: "browser",
  ttsSmooth: true,
  ttsFastFallback: false,
  followup: false,
  localChat: false, // legacy setting; migrated to chatMode
  chatMode: "",
  hostedConsent: false,
  ttsVoice: "af_heart",
  ttsSpeed: 1.0,
  voice: "en-IN",
  hold: 10,
  ready: false,
};
export type Pref = typeof defaults;
export const filters = {
  q: "",
  minutes: 0,
  year: 0,
  rating: 0,
  platform: "",
  genre: "",
  language: "",
  place: "",
  cost: "",
};
export type Feedback = Record<
  string,
  { vote?: number; save?: boolean; hide?: boolean }
>;
export function rank(
  p: Pref,
  f: typeof filters,
  feedback: Feedback,
  meta: Record<string, Meta>,
  mood: string,
  mode: string,
  seed: number,
  hour: number,
) {
  const words = (s: string) =>
    s
      .toLowerCase()
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  const match = (s: string, t: string) =>
    s.toLowerCase().includes(t.toLowerCase());
  const ranked = items
    .flatMap((i, index) => {
      let m = meta[i.id] || {},
        v = feedback[i.id] || {},
        providers = m.providers?.join(",") || "";
      if (
        (m.cert &&
          /^(A|R|X|18.*|NC-17|TV-MA|R18.*|M18|MA15\+|16.*)$/i.test(m.cert)) ||
        v.hide ||
        !match([i.title, i.desc, i.genre, i.artist, i.kind].join(" "), f.q) ||
        (f.minutes && i.min > f.minutes) ||
        (f.genre && f.genre !== i.genre) ||
        (f.language && i.lang !== f.language) ||
        (f.year && i.year !== f.year) ||
        (f.rating && (m.rating || 0) < f.rating) ||
        !match(providers, f.platform) ||
        (f.place && i.place !== f.place) ||
        (f.cost && i.cost !== f.cost)
      )
        return [];
      const why: string[] = [];
      let score = 0;
      function add(value: number, text: string) {
        score += value;
        why.push(text);
      }
      if (i.mood.includes(mood) && mood !== "Uncertain")
        add(mode === "Surprise" ? 1 : 6, mood + " pick");
      if (words(p.genres).includes(i.genre.toLowerCase()))
        add(3, "Favourite genre");
      if (i.lang && words(p.language).includes(i.lang.toLowerCase()))
        add(2, i.lang);
      if (words(p.subscriptions).some((s) => match(providers, s)))
        add(4, "On your services");
      if (
        (hour >= 18 && (i.when === "Evening" || i.genre === "Ambient")) ||
        (hour < 18 && hour >= 7 && i.when === "Daylight")
      )
        add(2, "Fits this time of day");
      if (f.minutes) add(i.min / f.minutes, "Fits your time");
      let affinity = items
        .filter((j) => j.genre === i.genre)
        .reduce((s, j) => s + (feedback[j.id]?.vote || 0), 0);
      if (affinity > 0) add(2, "Similar to likes");
      if (affinity < 0) score -= 2;
      score += (v.vote || 0) * 5;
      if (mode === "Surprise" && !v.vote) add(3, "Explore something new");
      score +=
        (Math.sin((index + 1) * 73) + 1) *
        (mode === "Surprise" ? 5 : 0.2);
      return [
        {
          ...i,
          score,
          why: why.slice(0, 2).join(" · ") || i.genre + " · " + i.min + " min",
        },
      ];
    })
    .sort((a, b) => b.score - a.score);
  if (!seed) return ranked;
  // Rotate within category and mood-fit groups rather than changing filters.
  // Keep the existing preference/feedback ranking inside each group.
  const groups = new Map<string, typeof ranked>();
  const key = (i: Item) => i.kind + ":" +
    (mode !== "Surprise" && mood !== "Uncertain" && i.mood.split(" ").includes(mood));
  for (const i of ranked) {
    const k = key(i);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(i);
  }
  for (const [k, group] of groups) {
    const offset = (seed * Math.min(3, Math.max(1, group.length - 1))) % group.length;
    groups.set(k, [...group.slice(offset), ...group.slice(0, offset)]);
  }
  return ranked.map(i => groups.get(key(i))!.shift()!);
}
