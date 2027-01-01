export type PrepKind = "expression" | "whisper" | "tts" | "chat";
export type PrepConfig = {
  ready: boolean; automatic: boolean; local: boolean; neural: boolean; whisper: boolean; expression?: boolean;
};
export function launchPreparation(config: PrepConfig): PrepKind[] {
  if (!config.ready || !config.automatic) return [];
  // Sequential to reduce RAM/CPU contention; Ollama last to maximize its warm window.
  return [
    ...(config.expression !== false ? ["expression" as const] : []),
    ...(config.whisper ? ["whisper" as const] : []),
    ...(config.neural ? ["tts" as const] : []),
    ...(config.local ? ["chat" as const] : []),
  ];
}
export function canAutoListen(launchOptInAtOpen: boolean, wake: boolean, visible: boolean, manualActivity: boolean) {
  return launchOptInAtOpen && wake && visible && !manualActivity;
}
