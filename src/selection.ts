// Only interpret deliberate, unambiguous choices from the previous recommendation.
export function choiceIndex(input: string, titles: string[]): number | null {
  const clean = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^\p{L}\p{N} ]/gu, " ")
      .replace(/\s+/g, " ")
      .trim();
  const q = clean(input);
  const stripped = q
    .replace(/^(?:how about|what about|let s watch|let s listen to|play|watch|choose|select|open|pick)\s+/, "")
    .replace(/^the\s+/, "")
    .replace(/^(?:number|option)\s+/, "")
    .replace(/\s+(?:one|please)$/, "");
  const words = ["one", "two", "three", "first", "second", "third"];
  const index = /^[1-3]$/.test(stripped)
    ? Number(stripped) - 1
    : words.includes(stripped)
      ? words.indexOf(stripped) % 3
      : -1;
  if (index >= 0) return index < titles.length ? index : -1;
  const matches = titles
    .map((title, i) =>
      clean(title) === stripped || clean(title) === q ? i : -1,
    )
    .filter((i) => i >= 0);
  return matches.length === 1 ? matches[0] : null;
}

export function choicePrompt(titles: string[], kind: "music" | "screen" | "activity") {
  return (
    titles.map((title, index) => index + 1 + ". " + title).join(". ") +
    ". Which would you like to " +
    (kind === "music" ? "listen to" : kind === "activity" ? "try" : "watch") +
    "? Say the number or title."
  );
}

// Recognize natural follow-ups before generic Q&A. "Pics" is ambiguous
// outside a current/recent recommendation selection; never globally correct it.
export function wantsMorePicks(input: string, hasPicks: boolean): boolean {
  const q = input.toLowerCase().replace(/’/g, "'").trim()
    .replace(/[.!? ]+$/, "").replace(/\s+/g, " ");
  const prefix = /^(?:(?:can|could|would|will) you\s+|(?:can|could|may) i\s+|do you have\s+|i(?:'d like| would like| want)\s+)?(?:please\s+)?(?:give me\s+|show me\s+|find me\s+|get\s+|offer\s+|suggest\s+|recommend\s+)?(?:some\s+|any\s+)?/;
  const request = q.replace(prefix, "").replace(/ please$/, "");
  const noun = "(?:picks|recommendations|options|suggestions|ones|one" + (hasPicks ? "|pics|pic" : "") + ")";
  if (new RegExp("^(?:more|another|different|new|other)(?: " + noun + ")?$").test(request))
    return true;
  if (/^(?:try again|refresh)(?: (?:picks|recommendations|options|suggestions))?$/.test(request))
    return true;
  return hasPicks && /^(?:something different|anything else|what else(?: do you have)?|another set)$/.test(request);
}
