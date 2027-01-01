/** Visual treatment only. The verbatim service status stays visible. */
export function voicePhase(state: string, on: boolean) {
  if (state.startsWith("Speaking")) return "speaking";
  if (state === "Processing" || /microphone paused|transcrib|finish|returning|preparing|connecting/i.test(state))
    return "working";
  if (on && /^(standby|awake|listening|dictating|follow-up)/i.test(state) && !/microphone off|disconnected|unavailable/i.test(state))
    return "listening";
  return "idle";
}
