export function quickReply(input: string): string | null {
  const q = input.toLowerCase().trim().replace(/[.!?]+$/, "").trim();
  if (/^(?:hi|hello|hey|good morning|good afternoon|good evening)$/.test(q))
    return "Hello! Ask me a question or request a movie or music recommendation.";
  if (/^(?:thanks|thank you|thanks a lot)$/.test(q)) return "You're welcome.";
  return null;
}
