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
