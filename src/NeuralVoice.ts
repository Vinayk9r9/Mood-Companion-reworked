// Stream bounded signed little-endian mono PCM chunks via the loopback server.
export class NeuralVoiceError extends Error {
  started: boolean;
  constructor(started: boolean) {
    super("Local neural speech unavailable");
    this.started = started;
  }
}
export async function playNeural(
  ctx: AudioContext,
  text: string,
  voice: string,
  speed: number,
  signal: AbortSignal,
  onStart: (ms: number) => void,
) {
  const abort = AbortSignal.any([signal, AbortSignal.timeout(65000)]);
  const startedAt = performance.now();
  const sources = new Set<AudioBufferSourceNode>();
  let started = false,
    nextTime = 0,
    carry: number | undefined;
  let drained: (() => void) | undefined;
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  function cleanup() {
    for (const source of sources) {
      try {
        source.stop();
      } catch {}
      source.disconnect();
    }
    sources.clear();
    drained?.();
    if (reader) void reader.cancel().catch(() => {});
  }
  abort.addEventListener("abort", cleanup, { once: true });
  try {
    if (ctx.state !== "running" || abort.aborted)
      throw Error("Audio not available");
    const response = await fetch("/api/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: text.slice(0, 900), voice, speed }),
      signal: abort,
    });
    if (
      !response.ok ||
      !response.body ||
      response.headers.get("X-PCM-Sample-Rate") !== "24000"
    )
      throw Error("Invalid voice response");
    reader = response.body.getReader();
    while (!abort.aborted) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value?.length) continue;
      const bytes = new Uint8Array(
        value.length + (carry === undefined ? 0 : 1),
      );
      if (carry !== undefined) bytes[0] = carry;
      bytes.set(value, carry === undefined ? 0 : 1);
      carry = bytes.length % 2 ? bytes[bytes.length - 1] : undefined;
      const count = Math.floor(bytes.length / 2);
      if (!count) continue;
      const view = new DataView(bytes.buffer);
      const buffer = ctx.createBuffer(1, count, 24000);
      const channel = buffer.getChannelData(0);
      for (let i = 0; i < count; i++)
        channel[i] = view.getInt16(i * 2, true) / 32768;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      sources.add(source);
      source.onended = () => {
        source.disconnect();
        sources.delete(source);
        if (!sources.size) drained?.();
      };
      nextTime = Math.max(nextTime, ctx.currentTime + 0.045);
      source.start(nextTime);
      nextTime += buffer.duration;
      if (!started) {
        started = true;
        onStart(Math.round(performance.now() - startedAt));
      }
      // Bound queued audio and let playback catch up.
      while (nextTime - ctx.currentTime > 12 && !abort.aborted)
        await new Promise((resolve) => setTimeout(resolve, 100));
    }
    if (abort.aborted || !started || carry !== undefined)
      throw Error("Speech interrupted");
    if (sources.size)
      await new Promise<void>((resolve) => {
        drained = resolve;
      });
    if (abort.aborted) throw Error("Speech interrupted");
  } catch {
    throw new NeuralVoiceError(started);
  } finally {
    cleanup();
    abort.removeEventListener("abort", cleanup);
  }
}
