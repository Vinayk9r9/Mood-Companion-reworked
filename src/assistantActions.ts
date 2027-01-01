// Model output is data, never arbitrary commands. Keep this allowlist aligned
// with local_actions.py. Only the UI may execute a confirmed proposal.
const navigation = {
  home: 0, movies: 2, music: 3, activities: 4, journal: 6, saved: 7, fun_mode: 10,
} as const;
const pageLabels = {
  home: "Home", movies: "Movies & TV", music: "Music", activities: "Activities",
  journal: "Journal and mood history", saved: "Saved", fun_mode: "Fun mode",
} as const;
const categories = ["movie", "tv", "music", "activities"] as const;
const moods = ["Happy", "Sad", "Angry", "Fearful", "Surprised", "Disgusted", "Neutral"] as const;
type Nav = keyof typeof navigation;
export type AssistantAction =
  | {kind: "navigate"; value: Nav}
  | {kind: "recommend"; value: typeof categories[number]}
  | {kind: "set_mood"; value: typeof moods[number]}
  | {kind: "select"; value: "1" | "2" | "3"};

export function parseAssistantAction(input: unknown): AssistantAction | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const obj = input as Record<string, unknown>;
  if (Object.keys(obj).length !== 2 || typeof obj.value !== "string") return null;
  if (obj.kind === "navigate" && Object.hasOwn(navigation, obj.value)) return obj as AssistantAction;
  if (obj.kind === "recommend" && (categories as readonly string[]).includes(obj.value)) return obj as AssistantAction;
  if (obj.kind === "set_mood" && (moods as readonly string[]).includes(obj.value)) return obj as AssistantAction;
  if (obj.kind === "select" && ["1", "2", "3"].includes(obj.value)) return obj as AssistantAction;
  return null;
}
export function actionLabel(action: AssistantAction, titles: string[] = []): string | null {
  switch (action.kind) {
    case "navigate": return "Open " + pageLabels[action.value];
    case "recommend": return "Find " + action.value + " recommendations";
    case "set_mood": return "Set your selected mood to " + action.value;
    case "select": return titles[Number(action.value) - 1] ? "Select " + titles[Number(action.value) - 1] : null;
  }
}
export function actionPage(action: Extract<AssistantAction, {kind: "navigate"}>) {
  return navigation[action.value];
}
export function actionCommand(action: Extract<AssistantAction, {kind: "recommend" | "select"}>) {
  return action.kind === "recommend" ? "recommend " + action.value : "number " + action.value;
}
export const isActionConfirmation = (text: string) => /^confirm (?:suggested )?action[.! ]*$/i.test(text.trim());
export const isActionCancellation = (text: string) => /^cancel (?:suggested )?action[.! ]*$/i.test(text.trim());
