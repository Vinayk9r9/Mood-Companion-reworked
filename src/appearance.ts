import { colors } from "./core.ts";

const secondary = {
  Happy: "#e9789d",
  Sad: "#6878bc",
  Angry: "#dd715d",
  Fearful: "#946cc9",
  Surprised: "#6c68d9",
  Disgusted: "#718b58",
  Neutral: "#7772af",
  Uncertain: "#69768e",
} satisfies Record<keyof typeof colors, string>;

/** Only a visual palette; never modifies the recommendation or sensor state. */
export function appearancePalette(mood: string, adaptive = true) {
  const key = adaptive
    ? Object.hasOwn(colors, mood) ? mood as keyof typeof colors : "Uncertain"
    : "Neutral";
  return { accent: colors[key], secondary: secondary[key] };
}
