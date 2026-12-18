export type ChatMode = "basic" | "local" | "hosted" | "auto";
export type ChatTurn = { role: "user" | "assistant"; content: string };
export function resolveChatMode(mode: string, legacyLocal: boolean): ChatMode {
  if (
    mode === "basic" ||
    mode === "local" ||
    mode === "hosted" ||
    mode === "auto"
  )
    return mode;
  return legacyLocal ? "local" : "basic";
}
export function chatPayload(
  mode: ChatMode,
  consent: boolean,
  question: string,
  localHistory: ChatTurn[],
  hostedHistory: ChatTurn[],
) {
  const local = mode === "auto" || mode === "local";
  const hosted = consent && (mode === "auto" || mode === "hosted");
  return {
    mode,
    hosted_consent: hosted,
    question: question.slice(0, 900),
    history: local ? localHistory.slice(-8) : [],
    hosted_history: hosted ? hostedHistory.slice(-8) : [],
  };
}
