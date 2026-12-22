import { useEffect, useRef, useState } from "react";
import { funCards, soundboard } from "./funMode.ts";

export function FunMode({ mood, beforePlay }: { mood: string; beforePlay: () => void }) {
  const [snapshot, setSnapshot] = useState(mood);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState("");
  const context = useRef<AudioContext | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const cards = funCards(snapshot);
  const card = cards[index % cards.length];
  const soundAnimation = soundboard.find(s => s.id === playing)?.gif;
  function stop() {
    window.clearTimeout(timer.current);
    const ctx = context.current;
    context.current = null;
    if (ctx) void ctx.close().catch(() => {});
    setPlaying("");
  }
  useEffect(() => () => {
    window.clearTimeout(timer.current);
    const ctx = context.current;
    context.current = null;
    if (ctx) void ctx.close().catch(() => {});
  }, []);
  async function play(id: string, notes: readonly number[]) {
    if (playing === id) { stop(); return; }
    beforePlay();
    stop();
    let ctx: AudioContext | null = null;
    try {
      ctx = new AudioContext();
      context.current = ctx;
      await ctx.resume();
      if (context.current !== ctx) return;
      setPlaying(id);
      const audio = ctx;
      notes.forEach((note, i) => {
        const tone = audio.createOscillator(), gain = audio.createGain();
        const now = audio.currentTime + i * .13;
        tone.frequency.value = note;
        tone.type = "sine";
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(.10, now + .02);
        gain.gain.linearRampToValueAtTime(0, now + .12);
        tone.connect(gain); gain.connect(audio.destination);
        tone.start(now); tone.stop(now + .13);
      });
      timer.current = window.setTimeout(stop, notes.length * 130 + 100);
    } catch { if (context.current === ctx) stop(); }
  }
  return <section className="panel stack">
    <div className="row">
      <h2>Fun mode</h2>
      <button onClick={() => {stop(); setSnapshot(mood); setIndex(0);}}>Use latest mood</button>
    </div>
    <p>{snapshot === "Uncertain" ? "General humour" : "Humour ideas for your " + snapshot.toLowerCase() + " mood"} · original offline cards</p>
    <article className="fun-card">
      <p>{card.setup}</p>
      <picture className="fun-animation">
        <source media="(prefers-reduced-motion: reduce)" srcSet={`/fun-gifs/${card.id}.png`} />
        <img src={`/fun-gifs/${card.id}.gif`} alt={card.emoji + " original cartoon"} width={240} height={152} />
      </picture>
      <h3>{card.punchline}</h3>
    </article>
    <div className="row">
      <button className="primary" onClick={() => play("card", card.sound)}>{playing === "card" ? "Stop card sound" : "Play meme sound"}</button>
      <button onClick={() => {stop(); setIndex(i => (i + 1) % cards.length);}}>Next meme-style card</button>
      <small>{index % cards.length + 1} / {cards.length}</small>
    </div>
    <section className="stack" aria-label="Soundboard">
      <div className="row"><h3>Soundboard</h3><button disabled={!playing} onClick={stop}>Stop all sounds</button></div>
      {soundAnimation && <picture className="fun-animation">
        <source media="(prefers-reduced-motion: reduce)" srcSet={`/fun-gifs/${soundAnimation}.png`} />
        <img src={`/fun-gifs/${soundAnimation}.gif`} alt="Original soundboard cartoon" width={240} height={152}/>
      </picture>}
      <div className="soundboard-grid">
        {soundboard.map(sound => <button key={sound.id}
          className={playing === sound.id ? "active" : ""}
          aria-pressed={playing === sound.id} onClick={() => play(sound.id, sound.notes)}>
          {playing === sound.id ? "◼" : "▶"} {sound.label}
        </button>)}
      </div>
    </section>
    <small>Sound is generated locally on request. These are original jokes, not fetched viral memes or their original audio.</small>
  </section>;
}
