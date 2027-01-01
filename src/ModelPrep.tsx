import { useEffect, useRef, useState } from "react";
import { launchPreparation, type PrepKind } from "./startup.ts";

type Props = {
  ready: boolean;
  automatic: boolean;
  local: boolean;
  neural: boolean;
  whisper: boolean;
  expression: boolean;
  voice: string;
  speed: number;
  busy: boolean;
};
const labels: Record<PrepKind, string> = {
  chat: "Local AI", tts: "Kokoro", expression: "EmotiEffLib", whisper: "Faster Whisper",
};

// Owned by the app, not by an individual page; navigation cannot restart preparation.
export function useModelPreparation(config: Props) {
  const launch = useRef(launchPreparation(config));
  const active = useRef<AbortController | null>(null);
  const [preparing, setPreparing] = useState<PrepKind | null>(null);
  const [messages, setMessages] = useState<string[]>([]);
  const [startupDone, setStartupDone] = useState(launch.current.length === 0);
  const [startupCancelled, setStartupCancelled] = useState(false);
  const isStartup = useRef(false);
  const latest = useRef(config);
  latest.current = config;

  function cancel() {
    if (!active.current) return;
    active.current.abort();
    active.current = null;
    setPreparing(null);
    setMessages(old => [...old, "Preparation cancelled. An active inference may finish in the background."]);
    if (isStartup.current) {
      setStartupCancelled(true);
      setStartupDone(true);
    }
    isStartup.current = false;
  }

  async function prepare(kinds: PrepKind[], startup = false) {
    if (!kinds.length || latest.current.busy || active.current) {
      if (startup) {
        setStartupCancelled(true);
        setStartupDone(true);
      }
      return;
    }
    const controller = new AbortController();
    active.current = controller;
    isStartup.current = startup;
    setMessages([]);
    try {
      for (const kind of kinds) {
        if (controller.signal.aborted || active.current !== controller) break;
        setPreparing(kind);
        try {
          const response = await fetch("/api/" + kind + "/prepare", {
            method: "POST",
            headers: {"Content-Type": "application/json"},
            body: kind === "tts" ? JSON.stringify({voice: latest.current.voice, speed: latest.current.speed}) : undefined,
            signal: AbortSignal.any([controller.signal, AbortSignal.timeout(45000)]),
          });
          const data = await response.json();
          if (active.current !== controller) return;
          if (!response.ok) throw Error(typeof data.detail === "string" ? data.detail : "Preparation failed.");
          if (!Number.isFinite(data.elapsed_ms) || data.elapsed_ms < 0) throw Error("Invalid preparation result.");
          const suffix = kind === "chat" ? "Ollama may unload the model after 15 minutes."
            : kind === "tts" ? "Voice model is loaded for this server session." : "Model is loaded.";
          setMessages(old => [...old, labels[kind] + " prepared in " + (data.elapsed_ms / 1000).toFixed(2) + " s. " + suffix]);
        } catch (error) {
          if (active.current !== controller) return;
          setMessages(old => [...old, labels[kind] + ": " + (error instanceof Error ? error.message : "Preparation failed.")]);
        }
      }
    } finally {
      if (active.current === controller) {
        active.current = null;
        setPreparing(null);
        if (startup) setStartupDone(true);
        isStartup.current = false;
      }
    }
  }
  useEffect(() => {
    if (launch.current.length) void prepare(launch.current, true);
    return () => {
      active.current?.abort();
      active.current = null;
    };
  }, []);
  // Interactions take priority, and changing engine settings invalidates a pending preparation.
  useEffect(() => { if (config.busy || (isStartup.current && !config.automatic)) cancel(); }, [config.busy, config.automatic]);
  useEffect(() => {
    return () => { if (active.current) cancel(); };
  }, [config.local, config.neural, config.whisper, config.expression, config.voice, config.speed]);

  const controls = (
    <div className="stack">
      <div className="row">
        {config.local && <button type="button" disabled={config.busy || preparing !== null} onClick={() => void prepare(["chat"])}>Prepare local AI</button>}
        {config.neural && <button type="button" disabled={config.busy || preparing !== null} onClick={() => void prepare(["tts"])}>Prepare Kokoro voice</button>}
        <button type="button" disabled={config.busy || preparing !== null} onClick={() => void prepare(["expression"])}>Prepare EmotiEffLib</button>
        {config.whisper && <button type="button" disabled={config.busy || preparing !== null} onClick={() => void prepare(["whisper"])}>Prepare Faster Whisper</button>}
        {preparing && <button type="button" onClick={cancel}>Cancel preparation</button>}
      </div>
      <small>Preparation loads installed models. No downloads, recordings or camera access.</small>
      {preparing && <small role="status">Preparing {labels[preparing]}…</small>}
      {messages.map((message, i) => <small role="status" key={i}>{message}</small>)}
    </div>
  );
  return {controls, preparing, preparingLabel: preparing ? labels[preparing] : "", startupDone, startupCancelled, messages, cancel};
}
