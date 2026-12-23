// Stream bounded signed little-endian mono PCM chunks via the loopback server.
export class NeuralVoiceError extends Error {
  started: boolean;
  slow: boolean;
  constructor(started: boolean, slow = false) {
    super("Local neural speech unavailable");
    this.started = started;
    this.slow = slow;
  }
}
export async function playNeural(
  ctx: AudioContext,
  text: string,
  voice: string,
  speed: number,
  signal: AbortSignal,
  onStart: (ms: number) => void,
  smooth = false,
  firstAudioDeadline = 0,
) {
  const firstAudioAbort = new AbortController();
  const abort = AbortSignal.any([signal, AbortSignal.timeout(100000), firstAudioAbort.signal]);
  const firstAudioTimer = firstAudioDeadline > 0
    ? setTimeout(() => firstAudioAbort.abort(), firstAudioDeadline)
    : undefined;
  const startedAt = performance.now();
  const sources = new Set<AudioBufferSourceNode>();
  let started = false,
    nextTime = 0,
    underruns = 0;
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
  function queue(bytes: Uint8Array) {
    const count = Math.floor(bytes.length / 2);
    if (!count) return;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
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
    // Do not inject gaps between adjacent network chunks.
    if (started && nextTime + 0.05 < ctx.currentTime) underruns++;
    if (!started || nextTime < ctx.currentTime)
      nextTime = ctx.currentTime + 0.075;
    source.start(nextTime);
    nextTime += buffer.duration;
    if (!started) {
      started = true;
      clearTimeout(firstAudioTimer);
      onStart(Math.round(performance.now() - startedAt));
    }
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
    let buffered: Uint8Array[] = [];
    let bufferedLength = 0;
    let received = 0;
    const byteRate = 24000 * 2;
    function flush() {
      const count = bufferedLength - (bufferedLength % 2);
      if (!count) return;
      const joined = new Uint8Array(bufferedLength);
      let offset = 0;
      for (const chunk of buffered) {
        joined.set(chunk, offset);
        offset += chunk.length;
      }
      queue(joined.subarray(0, count));
      // HTTP can split a 16-bit sample across two packets.
      buffered = count < joined.length ? [joined.subarray(count)] : [];
      bufferedLength = joined.length - count;
    }
    while (!abort.aborted) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value?.length) continue;
      received += value.length;
      if (received > 12 * 1024 * 1024) throw Error("Speech buffer too large");
      bufferedLength += value.length;
      buffered.push(value);
      if (smooth) continue;
      // Reserve half a second before initial playback. Coalesce subsequent
      // network fragments when possible, but drain quickly near underrun.
      const threshold = started
        ? (nextTime - ctx.currentTime < 0.20 ? 2 : byteRate * 0.10)
        : byteRate * 0.50;
      if (bufferedLength >= threshold) flush();
      while (nextTime - ctx.currentTime > 12 && !abort.aborted)
        await new Promise((resolve) => setTimeout(resolve, 100));
    }
    if (abort.aborted || bufferedLength % 2) throw Error("Speech interrupted");
    flush();
    if (!started) throw Error("Speech interrupted");
    if (sources.size)
      await new Promise<void>((resolve) => {
        drained = resolve;
      });
    if (abort.aborted) throw Error("Speech interrupted");
    return { underruns };
  } catch {
    throw new NeuralVoiceError(started, firstAudioAbort.signal.aborted);
  } finally {
    clearTimeout(firstAudioTimer);
    cleanup();
    abort.removeEventListener("abort", cleanup);
  }
}
