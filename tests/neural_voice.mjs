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

test("streaming combines fragments into a reserve and preserves all samples", async () => {
  const prior = globalThis.fetch;
  const queued = [];
  const ctx = {
    state: "running", currentTime: 0, destination: {},
    createBuffer(_channels, count, rate) {
      const data = new Float32Array(count);
      queued.push(data);
      return {duration: count/rate, getChannelData: () => data};
    },
    createBufferSource() {
      return {connect(){}, disconnect(){}, stop(){}, start(){setTimeout(() => this.onended?.(), 1)}};
    },
  };
  const bytes = new Uint8Array(24004);
  bytes[0] = 0; bytes[1] = 128; bytes[24002] = 0; bytes[24003] = 64;
  globalThis.fetch = async () => new Response(new ReadableStream({
    start(c) {
      for (let i=0; i<bytes.length; i+=127) c.enqueue(bytes.slice(i, i+127));
      c.close();
    }
  }), {headers: {"X-PCM-Sample-Rate":"24000"}});
  try {
    let first = 0;
    const result = await playNeural(ctx, "Hello", "af_heart", 1, new AbortController().signal, ()=>first++);
    assert.equal(first, 1);
    assert.equal(result.underruns, 0);
    const all = queued.flatMap(a=>Array.from(a));
    assert.ok(queued[0].length >= 12000);
    assert.equal(all.length, 12002);
    assert.equal(all[0], -1);
    assert.equal(all.at(-1), 0.5);
  } finally { globalThis.fetch = prior; }
});

test("optional first-audio deadline cancels a slow fetch before speech begins", async () => {
  const prior = globalThis.fetch;
  let aborted = false;
  globalThis.fetch = async (_url, {signal}) => new Promise((resolve, reject) => {
    signal.addEventListener("abort", () => {
      aborted = true;
      reject(new DOMException("Aborted", "AbortError"));
    }, {once: true});
  });
  try {
    await assert.rejects(
      playNeural({state:"running"}, "Hi", "af_heart", 1, new AbortController().signal, () => assert.fail("Played before timeout"), false, 15),
      error => error instanceof NeuralVoiceError && error.slow && !error.started
    );
    assert.equal(aborted,true);
  } finally {globalThis.fetch = prior;}
});
