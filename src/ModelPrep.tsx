import { useEffect, useRef, useState } from "react";

type Props = {
  local: boolean;
  neural: boolean;
  voice: string;
  speed: number;
  busy: boolean;
};

export function ModelPrep({ local, neural, voice, speed, busy }: Props) {
  const active = useRef<AbortController | null>(null);
  const [preparing, setPreparing] = useState<"chat" | "tts" | null>(null);
  const [message, setMessage] = useState("");
  useEffect(() => {
    setPreparing(null);
    setMessage("");
    return () => {
      active.current?.abort();
      active.current = null;
    };
  }, [local, neural, voice, speed]);
  // A microphone session or new answer takes priority over preparation.
  useEffect(() => {
    if (busy && active.current) {
      active.current.abort();
      active.current = null;
      setPreparing(null);
      setMessage(
        "Preparation cancelled. An active inference may finish in the background.",
      );
    }
  }, [busy]);
  if (!local && !neural) return null;

  async function prepare(kind: "chat" | "tts") {
    if (busy || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setPreparing(kind);
    setMessage(kind === "chat" ? "Preparing local AI…" : "Preparing Kokoro…");
    try {
      const response = await fetch("/api/" + kind + "/prepare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: kind === "tts" ? JSON.stringify({ voice, speed }) : undefined,
        signal: AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(45000),
        ]),
      });
      const data = await response.json();
      if (active.current !== controller) return;
      if (!response.ok)
        throw Error(
          typeof data.detail === "string" ? data.detail : "Preparation failed.",
        );
      if (!Number.isFinite(data.elapsed_ms) || data.elapsed_ms < 0)
        throw Error("Invalid preparation result.");
      setMessage(
        (kind === "chat" ? "Local AI prepared in " : "Kokoro prepared in ") +
          (data.elapsed_ms / 1000).toFixed(2) +
          " s. " +
          (kind === "chat"
            ? "Ollama may unload the model after 15 minutes."
            : "Voice model is loaded for this server session."),
      );
    } catch (error) {
      if (active.current === controller)
        setMessage(
          error instanceof Error ? error.message : "Preparation failed.",
        );
    } finally {
      if (active.current === controller) {
        active.current = null;
        setPreparing(null);
      }
    }
  }

  return (
    <div className="stack">
      <div className="row">
        {local && (
          <button
            type="button"
            disabled={busy || preparing !== null}
            onClick={() => void prepare("chat")}
          >
            Prepare local AI
          </button>
        )}
        {neural && (
          <button
            type="button"
            disabled={busy || preparing !== null}
            onClick={() => void prepare("tts")}
          >
            Prepare Kokoro voice
          </button>
        )}
        {preparing && (
          <button
            type="button"
            onClick={() => {
              active.current?.abort();
              active.current = null;
              setPreparing(null);
              setMessage(
                "Preparation cancelled. An active inference may finish in the background.",
              );
            }}
          >
            Cancel preparation
          </button>
        )}
      </div>
      <small>
        Optional preparation loads installed models into memory before a
        conversation. No model downloads or microphone access.
      </small>
      {message && <small role="status">{message}</small>}
    </div>
  );
}
