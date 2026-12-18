import {test} from "node:test";
import assert from "node:assert/strict";
import {playNeural, NeuralVoiceError} from "../src/NeuralVoice.ts";
test("streams split little-endian samples and completes playback", async () => {
  const prior = globalThis.fetch;
  const buffers = [];
  const ctx = {
    state:"running", currentTime:0, destination:{},
    createBuffer(_channels, count, rate) {
      assert.equal(rate, 24000);
      const samples = new Float32Array(count);
      buffers.push(samples);
      return {duration: count / rate, getChannelData: () => samples};
    },
    createBufferSource() {
      return {connect(){}, disconnect(){}, stop(){}, start(){setTimeout(() => this.onended?.(), 1)}};
    },
  };
  globalThis.fetch = async () => new Response(new ReadableStream({
    start(c) {c.enqueue(new Uint8Array([0])); c.enqueue(new Uint8Array([128,0,64])); c.close();}
  }), {headers: {"X-PCM-Sample-Rate":"24000"}});
  try {
    let started = false;
    await playNeural(ctx, "Hello", "af_heart", 1, new AbortController().signal, () => {started = true;});
    assert.equal(started,true);
    assert.deepEqual(Array.from(buffers[0]),[-1,0.5]);
    buffers.length = 0;
    await playNeural(ctx, "Hello", "af_heart", 1, new AbortController().signal, () => {}, true);
    assert.equal(buffers.length, 1);
    assert.deepEqual(Array.from(buffers[0]), [-1,0.5]);
    globalThis.fetch = async () => new Response("missing", {status:503});
    await assert.rejects(playNeural(ctx, "Hello", "af_heart", 1, new AbortController().signal, ()=>{}),
      error => error instanceof NeuralVoiceError && !error.started);
  } finally {globalThis.fetch = prior;}
});
