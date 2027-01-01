// Deterministic app-state questions. No user mood or journal data is sent
// to the language model to answer these queries.
function clean(input: string) {
  return input.toLowerCase().replace(/’/g, "'").trim().replace(/[.!? ]+$/, "")
    .replace(/^(?:okay|ok|before that|and|so)[, ]+/, "")
    .replace(/\s+/g, " ");
}

export function moodQuestion(input: string): "mood" | "ambiguous" | null {
  const q = clean(input).replace(/^(?:(?:can|could|would) you (?:please )?)?(?:tell me|check for me)\s+/, "");
  if (/^(?:(?:what(?:'s| is| was) )?(?:my )?(?:current )?mood(?: (?:right now|now|currently|at the moment|just now))?)$/.test(q))
    return "mood";
  if (/^how (?:am i|do i) feel(?:ing)? (?:right now|now|currently)$/.test(q)) return "mood";
  // Only disambiguate the exact observed "my board right now" pattern.
  // Do not rewrite arbitrary board-related questions or names.
  if (/^what(?:'s| is| was) my board (?:right now|now|at the moment)$/.test(q)) return "ambiguous";
  return null;
}

const menuPages = {
  home: 0, dashboard: 0, "live monitor": 1,
  "movies & tv": 2, "movies and tv": 2, movies: 2, music: 3, activities: 4,
  assistant: 5, journal: 6, journals: 6, "mood history": 6, history: 6,
  saved: 7, "saved list": 7, preferences: 8, settings: 8, privacy: 9, "fun mode": 10,
} as const;
type AppNav = {kind: "page"; page: number} | {kind: "clarify-journal"};

export function menuNavigation(input: string): AppNav | null {
  const q = clean(input);
  const match = q.match(/^(?:(?:can|could|would) you (?:please )?|please )?(open|go to|take me to|bring me to|switch to|navigate to|show me|show) (?:the |my )?(.+?)(?: please)?$/);
  const destination = match?.[2] || q.replace(/^(?:my|the) /, "");
  if (match && /^(?:jordan's|jordans|jordan|journal's)$/.test(destination))
    return {kind: "clarify-journal"};
  // Bare media words and "show me music" still produce recommendations.
  if (!match && !/^(?:journal|journals|mood history|history|saved|saved list)$/.test(destination))
    return null;
  if ((match?.[1] === "show me" || match?.[1] === "show") && /^(?:movies|movies & tv|movies and tv|music|activities)$/.test(destination))
    return null;
  if (Object.hasOwn(menuPages, destination))
    return {kind: "page", page: menuPages[destination as keyof typeof menuPages]};
  return null;
}

export function menuQuestion(input: string) {
  const q = clean(input);
  return /^(?:it(?:'s| is) in (?:the|your|my) menu|(?:show me|open|show) (?:the |your )?menu|what(?:'s| is) in (?:the|your|my) menu|what (?:pages|sections) (?:are there|can i open))$/.test(q);
}
