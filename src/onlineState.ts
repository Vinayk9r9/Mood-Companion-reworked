export type DiscoveryState = "idle" | "loading" | "ready" | "fallback";
export function catalogueMode(online: boolean, state: DiscoveryState) {
  if (!online || state === "fallback") return "offline";
  return state === "ready" ? "online" : "loading";
}
export function discoveryKey(
  region: string,
  mood: string,
  mode: string,
  minutes: number,
) {
  return JSON.stringify([region, mood, mode, minutes]);
}

// Session-only cursor for each independent filter combination. Navigation
// reuses the loaded results; a new request advances to the next provider page.
export function nextDiscoveryPage(cursors: Map<string, number>, key: string) {
  const page = (cursors.get(key) || 0) % 5 + 1;
  // Bound memory if the user tries many different filter combinations.
  if (cursors.size >= 100 && !cursors.has(key)) cursors.delete(cursors.keys().next().value!);
  cursors.set(key, page);
  return page;
}
