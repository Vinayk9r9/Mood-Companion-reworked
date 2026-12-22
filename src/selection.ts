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
