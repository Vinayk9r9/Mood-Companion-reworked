import { useEffect, useRef, useState } from "react";
import { Camera, Mic, Square, Pause, VolumeX } from "lucide-react";
import { playNeural, NeuralVoiceError } from "./NeuralVoice.ts";
import type { Signal } from "./signals.ts";
import { ExpressionBench } from "./ExpressionBench.tsx";
import { Tracker, colors, type Scores, type Pref } from "./core.ts";
import { canAutoListen } from "./startup.ts";
import { voicePhase } from "./voiceUi.ts";
export function CameraPanel({
  active,
  setActive,
  visible,
  report,
  engine,
  compare,
  current,
  openModelSettings,
}: {
  active: boolean;
  setActive: (b: boolean) => void;
  visible: boolean;
  report: (s: string) => void;
  engine: Pref["expressionEngine"];
  compare: boolean;
  current: {name: string; source: "manual" | "camera" | "none"};
  openModelSettings: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null),
    tracker = useRef(new Tracker()),
    latest = useRef(report);
  latest.current = report;
  const [msg, message] = useState("Camera off"),
    [stats, setStats] = useState<Scores>({}),
    [box, setBox] = useState<number[]>([]),
    [paused, pause] = useState(false),
    [cal, setCal] = useState(false),
    [estimate, setEstimate] = useState("Uncertain"),
    [latency, setLatency] = useState<number | null>(null),
    [aspect, setAspect] = useState(4 / 3),
    [comparison, setComparison] = useState<
      Record<string, { scores: Scores; ms: number }>
    >({}),
    [comparisonError, setComparisonError] = useState("");
  useEffect(() => {
    let alive = true,
      stream: MediaStream | undefined,
      timer = 0;
    const controller = new AbortController(),
      t = tracker.current;
    function reset(s: string) {
      message(s);
      setStats({});
      setEstimate("Uncertain");
      setLatency(null);
      setComparison({});
      setComparisonError("");
      setBox([]);
      t.clear();
      latest.current("Uncertain");
    }
    if (!active || paused) {
      reset(paused ? "Paused · camera released" : "Camera off");
      return;
    }
    reset("Requesting camera…");
    const canvas = document.createElement("canvas");
    async function tick() {
      if (!alive) return;
      try {
        const v = video.current!;
        if (v.videoWidth) {
          canvas.width = 480;
          canvas.height = Math.min(
            800,
            Math.round((480 * v.videoHeight) / v.videoWidth),
          );
          canvas
            .getContext("2d")!
            .drawImage(v, 0, 0, canvas.width, canvas.height);
          const body = await new Promise<Blob | null>((r) =>
            canvas.toBlob(r, "image/jpeg", 0.85),
          );
          if (!alive) return;
          const res = await fetch(
            "/api/frame?engine=" + engine + "&compare=" + compare,
            {
              method: "POST",
              body,
              signal: controller.signal,
            },
          );
          if (res.status === 429) { timer = window.setTimeout(tick, 1500); return; }
          if (!res.ok) throw Error();
          const d = await res.json();
          if (!alive) return;
          if (!d.scores) reset(d.message);
          else {
            const label = t.update(d.scores);
            latest.current(label);
            setEstimate(label);
            setLatency(d.ms);
            setStats({ ...t.average });
            setComparison(d.comparison || {});
            setComparisonError(d.comparison_error || "");
            setBox(d.box);
            message(
              (label === "Uncertain" ? "Uncertain · hold steady" : label) +
                " · " +
                d.ms +
                " ms",
            );
          }
        }
        timer = window.setTimeout(tick, 400);
      } catch {
        if (alive) {
          reset("Analysis unavailable. Restart local server.");
          stream?.getTracks().forEach((t) => t.stop());
        }
      }
    }
    navigator.mediaDevices
      ?.getUserMedia({ video: { width: 640, height: 480 }, audio: false })
      .then(async (s) => {
        stream = s;
        if (!alive) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        s.getVideoTracks()[0].onended = () => {
          if (alive) {
            reset("Camera disconnected");
            alive = false;
            clearTimeout(timer);
            controller.abort();
          }
        };
        video.current!.srcObject = s;
        await video.current!.play();
        if (alive && video.current!.videoWidth && video.current!.videoHeight)
          setAspect(video.current!.videoWidth / video.current!.videoHeight);
        tick();
      })
      .catch(() => {
        if (alive) {
          stream?.getTracks().forEach((t) => t.stop());
          reset("Camera unavailable or permission denied. Use manual mood.");
        }
      });
    if (!navigator.mediaDevices)
      reset("Camera needs localhost or a secure browser.");
    return () => {
      alive = false;
      controller.abort();
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [active, paused, engine, compare]);
  useEffect(() => {
    if (!active) {
      pause(false);
      tracker.current.baseline = {};
      setCal(false);
    }
  }, [active]);
  const formatScore = (v: number) => (v > 0 && v < 0.0001 ? "<0.01" : (v * 100).toFixed(2)) + "%";
  const scoreRows = (scores: Scores) => Object.entries(scores).map(([label, value]) => (
    <div className="meter expression-meter" key={label}>
      <span>{label}</span>
      <progress aria-label={label + " expression score"} value={value} max={1}
        style={{accentColor: colors[label as keyof typeof colors]}} />
      <span>{formatScore(value)}</span>
    </div>
  ));
  return (
    <>
      <section hidden={!visible} className="panel camera live-camera">
        <div className="camera-feed">
          <div className="camera-section-head">
            <h2>Camera preview</h2>
            <small>{active && !paused ? "Camera session" : paused ? "Paused" : "Off"}</small>
          </div>
          <div className="preview" style={{aspectRatio: aspect, maxWidth: Math.round(420 * aspect)}}>
            <video ref={video} muted playsInline hidden={!active || paused} />
            {!!box.length && active && !paused && (
              <i style={{left: 100 * box[0] + "%", top: 100 * box[1] + "%",
                width: 100 * box[2] + "%", height: 100 * box[3] + "%"}} />
            )}
            {(!active || paused) && <div className="camera-empty"><Camera size={42}/><span>{paused ? "Camera paused" : "Camera off"}</span></div>}
          </div>
          <p className="camera-status" role="status">{msg}</p>
          <div className="row">
            <button className="primary" onClick={() => setActive(!active)}>
              {active ? <Square /> : <Camera />}{active ? "Turn off" : "Enable camera"}
            </button>
            {active && <button onClick={() => pause(!paused)}><Pause />{paused ? "Resume" : "Pause"}</button>}
          </div>
          <p className="camera-note">Camera frames are analysed on your local server and discarded. Use the camera alone; expression estimates can be wrong.</p>
        </div>
        <div className="camera-analysis">
          <div className="camera-section-head">
            <h2>Current mood context</h2>
            <button onClick={openModelSettings}>Model settings</button>
          </div>
          <div className="current-expression" style={{borderColor: colors[current.name as keyof typeof colors]}}>
            <small>{current.source === "manual" ? "Your selection" : current.source === "camera" ? "Camera estimate" : "No confident estimate"}</small>
            <h3>{current.name}</h3>
            <small>{current.source === "manual" ? "Camera expression: " + estimate : "An expression estimate is not a confirmed mood."}</small>
          </div>
          <div className="camera-model-line">
            <span>{engine === "emotiefflib" ? "EmotiEffLib" : "MobileFaceNet"}{compare ? " · comparison on" : ""}</span>
            {latency !== null && <span>{latency} ms</span>}
          </div>
          <h3>Expression scores</h3>
          {Object.keys(stats).length ? <div className="expression-scores">{scoreRows(stats)}</div>
            : <p className="camera-note">Scores appear after a usable camera frame is analysed.</p>}
          {comparisonError && <p role="status">{comparisonError}</p>}
          <details className="camera-calibration">
            <summary>Calibration{cal ? " · active" : ""}</summary>
            <p>Relax your face and hold still before calibrating. Calibration lasts until you turn off the camera.</p>
            <button disabled={!cal && tracker.current.count < 4}
              onClick={() => {
                const t = tracker.current;
                t.baseline = cal ? {} : { ...t.average };
                t.clear();
                setCal(!cal);
                latest.current("Uncertain");
                setEstimate("Uncertain");
                setStats({});
              }}>
              {cal ? "Reset calibration" : "Use current face as neutral"}
            </button>
          </details>
          {compare && Object.keys(comparison).length > 0 && (
            <details className="camera-calibration">
              <summary>Raw model comparison</summary>
              {Object.entries(comparison).map(([name, result]) => (
                <div key={name} className="expression-scores">
                  <h3>{name === "mobilefacenet" ? "MobileFaceNet" : "EmotiEffLib"}</h3>
                  <small>Inference: {result.ms} ms</small>
                  {scoreRows(result.scores)}
                </div>
              ))}
            </details>
          )}
        </div>
      </section>
      <div hidden={!visible || !compare}><ExpressionBench comparison={comparison} /></div>
    </>
  );
}

export function useVoice(
  p: Pref,
  run: (q: string, signal: AbortSignal, tone?: Signal) => string | Promise<string>,
  insertDictation: (text: string) => void,
  beta = false,
) {
  const rec = useRef<any>(null),
    socket = useRef<WebSocket | null>(null),
    pendingCommand = useRef<AbortController | null>(null),
    audioContext = useRef<AudioContext | null>(null),
    pausedSocket = useRef<WebSocket | null>(null),
    [ttsNote, setTtsNote] = useState(""),
    [state, status] = useState("Idle"),
    [log, setLog] = useState<string[]>([]),
    [on, setOn] = useState(false),
    [dictation, setDictation] = useState(false),
    [recording, setRecording] = useState(false),
    [latency, setLatency] = useState<number | null>(null),
    [testResult, setTestResult] = useState<{
      heard: string;
      matched: boolean;
    } | null>(null);
  const validPhrase = (value: string) =>
    value.length <= 80 && /^[a-zA-Z]+(?: +[a-zA-Z]+){1,7}$/.test(value.trim());
  const validWake =
    validPhrase(p.wakePhrase) &&
    (!p.wakeAlias.trim() || validPhrase(p.wakeAlias));
  const manualActivity = useRef(false);
  const launchOptInAtOpen = useRef(p.ready && p.wake && p.launchVoice);
  const latest = useRef(run),
    settings = useRef(p),
    insert = useRef(insertDictation);
  latest.current = run;
  settings.current = p;
  insert.current = insertDictation;

  function stop() {
    manualActivity.current = true;
    pendingCommand.current?.abort();
    pendingCommand.current = null;
    pausedSocket.current = null;
    const r = rec.current,
      ws = socket.current;
    rec.current = null;
    socket.current = null;
    r?.abort();
    ws?.close();
    window.speechSynthesis?.cancel();
    const ctx = audioContext.current;
    audioContext.current = null;
    if (ctx) void ctx.close().catch(() => {});
    status("Idle");
    setOn(false);
    setDictation(false);
    setRecording(false);
  }
  function stopBrowser() {
    if (!socket.current) stop();
  }
  function unlockAudio() {
    try {
      const ctx = audioContext.current || new AudioContext();
      audioContext.current = ctx;
      if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    } catch {}
  }
  function resumeLocal(local: WebSocket, followup = false) {
    if (socket.current !== local || local.readyState !== WebSocket.OPEN) return;
    status(followup ? "Preparing follow-up" : "Returning to standby");
    // Let the physical speaker output tail decay before reopening the mic.
    setTimeout(() => {
      if (
        socket.current === local &&
        local.readyState === WebSocket.OPEN &&
        !pendingCommand.current
      )
        local.send(followup ? "resume-followup" : "resume");
    }, 150);
  }
  function interrupt() {
    const local = pausedSocket.current;
    pendingCommand.current?.abort();
    pendingCommand.current = null;
    pausedSocket.current = null;
    window.speechSynthesis?.cancel();
    if (local) resumeLocal(local);
    else status(rec.current ? "Listening" : "Idle");
  }
  async function send(q: string, local?: WebSocket, tone?: Signal) {
    if (!q.trim()) return;
    manualActivity.current = true;
    // Typed commands stop an existing local mic session before speech.
    if (!local && socket.current) stop();
    if (
      !local &&
      settings.current.speak &&
      settings.current.ttsEngine === "kokoro"
    )
      unlockAudio();
    status("Processing");
    setTtsNote("");
    pendingCommand.current?.abort();
    window.speechSynthesis?.cancel();
    const controller = new AbortController();
    pendingCommand.current = controller;
    pausedSocket.current = local || null;
    setLog(l => [...l.slice(-99), "You · " + q]);
    let answer: string;
    try {
      answer = await latest.current(q, controller.signal, tone);
      if (controller.signal.aborted || pendingCommand.current !== controller)
        return;
    } catch {
      if (controller.signal.aborted) return;
      answer = "The request failed. Please try again.";
    }
    setLog((l) => [...l.slice(-99), "Companion · " + answer]);
    if (local && socket.current !== local) return;
    function done() {
      if (pendingCommand.current !== controller) return;
      pendingCommand.current = null;
      pausedSocket.current = null;
      if (local)
        resumeLocal(
          local,
          settings.current.followup &&
            !/^(?:end conversation|go to standby|that.s all|no thanks)[.! ]*$/i.test(
              q.trim(),
            ),
        );
      else status("Idle");
    }
    if (
      !settings.current.speak ||
      /stop (listening|speaking|talking)/i.test(q)
    ) {
      done();
      return;
    }
    // Stop browser recognition before any speech output.
    const r = rec.current;
    if (r) {
      rec.current = null;
      r.abort();
      setOn(false);
    }
    status("Speaking · microphone paused");
    const config = settings.current;
    if (config.ttsEngine === "kokoro") {
      const ctx = audioContext.current;
      if (config.ttsSmooth) status("Speaking · preparing smooth audio");
      try {
        if (!ctx || ctx.state !== "running") throw new NeuralVoiceError(false);
        let firstAudio: number | undefined;
        const playback = await playNeural(
          ctx,
          answer,
          config.ttsVoice,
          config.ttsSpeed,
          controller.signal,
          (ms) => {
            status("Speaking · microphone paused");
            firstAudio = ms;
            setTtsNote("Kokoro first audio queued: " + ms + " ms");
          },
          config.ttsSmooth,
          config.ttsFastFallback ? 4000 : 0,
        );
        if (!controller.signal.aborted && firstAudio !== undefined)
          setTtsNote("Kokoro first audio queued: " + firstAudio + " ms · " +
            playback.underruns + " playback gap(s)");
        done();
        return;
      } catch (error) {
        if (controller.signal.aborted) return;
        setTtsNote(error instanceof NeuralVoiceError && error.slow
          ? "Kokoro took over 4 seconds to start · trying local system voice."
          : error instanceof NeuralVoiceError && error.started
          ? "Kokoro interrupted · retrying once from the beginning with a local system voice."
          : "Kokoro unavailable · trying local browser voice.");
      }
    }
    if (!window.speechSynthesis) {
      done();
      return;
    }
    const u = new SpeechSynthesisUtterance(answer);
    u.lang = config.voice;
    u.rate = config.ttsSpeed;
    if (local || config.ttsEngine === "kokoro") {
      const voices = window.speechSynthesis.getVoices();
      const voice =
        voices.find((v) => v.localService && v.lang === u.lang) ||
        voices.find((v) => v.localService && v.lang.startsWith("en"));
      if (!voice) {
        setTtsNote("No local system voice available. Text response remains available.");
        done();
        return;
      }
      u.voice = voice;
      u.lang = voice.lang;
    }
    u.onend = u.onerror = done;
    window.speechSynthesis.speak(u);
  }
  // Original two-note tone, generated locally. No sound files or network calls.
  function playWakeChime(): Promise<void> {
    const ctx = audioContext.current;
    if (!ctx || ctx.state !== "running") return Promise.resolve();
    const start = ctx.currentTime + 0.015;
    return new Promise((resolve) => {
      [660, 880].forEach((frequency, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const at = start + i * 0.085;
        osc.type = "sine";
        osc.frequency.value = frequency;
        gain.gain.setValueAtTime(0, at);
        gain.gain.linearRampToValueAtTime(0.15, at + 0.015);
        gain.gain.linearRampToValueAtTime(0, at + 0.08);
        osc.connect(gain).connect(ctx.destination);
        osc.onended = () => {
          osc.disconnect();
          gain.disconnect();
          if (i === 1) resolve();
        };
        osc.start(at);
        osc.stop(at + 0.09);
      });
    });
  }
  function startLocal(test = false, dictate = false) {
    if (beta) return status("Offline host microphone is disabled in beta.");
    const phrase = p.wakePhrase.trim();
    if (!dictate && !validWake) {
      status("Enter 2–8 English words in Voice settings.");
      return;
    }
    // Unlock audio from the explicit Start listening click, not a later socket event.
    if (!test && !dictate && (p.wakeChime || p.ttsEngine === "kokoro"))
      unlockAudio();
    setTestResult(null);
    setLatency(null);
    const ws = new WebSocket("ws://" + location.host + "/api/voice");
    socket.current = ws;
    setOn(true);
    setDictation(dictate);
    status("Connecting to local voice service");
    ws.onopen = () => {
      if (socket.current === ws)
        ws.send(
          JSON.stringify(
            dictate
              ? {
                  enable: true,
                  mode: "dictation",
                  autoFinish: p.autoFinishDictation,
                }
              : {
                  enable: true,
                  phrase,
                  sensitivity: p.wakeSensitivity,
                  alias: p.wakeAlias.trim(),
                  engine: p.wakeEngine,
                  wakeChime: !test && p.wakeChime,
                  followup: !test && p.followup,
                  ...(!test && p.wakeEngine === "whisper" && p.voiceSignal ? { voiceSignal: true } : {}),
                  test,
                },
          ),
        );
    };
    ws.onmessage = (event) => {
      if (socket.current !== ws) return;
      const data = JSON.parse(event.data);
      if (typeof data.elapsed_ms === "number") setLatency(data.elapsed_ms);
      if (data.error) {
        stop();
        status(data.error);
      } else if (typeof data.dictation === "string") {
        stop();
        if (data.dictation.trim()) {
          insert.current(data.dictation.trim());
          status("Dictation ready · review and send");
        } else status("No speech recognized · try again");
      } else if (data.testResult) {
        stop();
        setTestResult(data.testResult);
        status("Wake phrase test complete · microphone off");
      } else if (data.cue === "wake") {
        status(data.state);
        void playWakeChime()
          .catch(() => {})
          .then(() => {
            if (socket.current === ws && ws.readyState === WebSocket.OPEN)
              ws.send("cue-done");
          });
      } else if (data.command) send(data.command, ws, data.voiceSignal);
      else if (data.state) {
        status(data.state);
        if (dictate) setRecording(data.recording === true);
      }
    };
    ws.onerror = () => {
      if (socket.current !== ws) return;
      stop();
      status("Local voice unavailable · check setup in README");
    };
    ws.onclose = () => {
      if (socket.current !== ws) return;
      stop();
      status("Local voice disconnected · microphone off");
    };
  }
  function startOnLaunch() {
    if (beta) return;
    if (!canAutoListen(launchOptInAtOpen.current && settings.current.launchVoice,
      settings.current.wake, !document.hidden, manualActivity.current) ||
      socket.current || rec.current || !validWake) return;
    // One attempt per opening. The server retains its exclusive local mic lock.
    manualActivity.current = true;
    startLocal();
  }
  function start() {
    stop();
    if (p.wake && !beta) return startLocal();
    if (p.speak && p.ttsEngine === "kokoro") unlockAudio();
    const R =
      (window as any).SpeechRecognition ||
      (window as any).webkitSpeechRecognition;
    if (!R) return status("Speech unavailable · type instead");
    if (beta && !window.confirm("Use your device microphone for this request? Your browser speech provider may process audio online.")) return;
    const r = new R();
    rec.current = r;
    r.lang = p.voice;
    r.continuous = false;
    r.onresult = (e: any) => {
      if (rec.current !== r || window.speechSynthesis?.speaking) return;
      send(e.results[e.resultIndex][0].transcript.trim());
    };
    r.onerror = (e: any) => {
      if (rec.current === r) {
        stop();
        status("Mic · " + e.error);
      }
    };
    r.onend = () => {
      if (rec.current === r) {
        rec.current = null;
        setOn(false);
        if (!window.speechSynthesis?.speaking) status("Idle");
      }
    };
    try {
      r.start();
      setOn(true);
      status("Listening");
    } catch {
      stop();
      status("Mic unavailable");
    }
  }
  useEffect(() => {
    window.addEventListener("pagehide", stop);
    // A browser may block chimes/speech before its first user gesture.
    function unlockOnGesture() {
      if (socket.current && (settings.current.wakeChime || settings.current.ttsEngine === "kokoro"))
        unlockAudio();
    }
    window.addEventListener("pointerdown", unlockOnGesture);
    window.addEventListener("keydown", unlockOnGesture);
    return () => {
      window.removeEventListener("pointerdown", unlockOnGesture);
      window.removeEventListener("keydown", unlockOnGesture);
      window.removeEventListener("pagehide", stop);
      stop();
    };
  }, []);
  return {
    on,
    state,
    startOnLaunch,
    send,
    stop,
    interrupt,
    stopBrowser,
    validWake,
    testResult,
    clearTest: () => setTestResult(null),
    test: () => {
      stop();
      startLocal(true);
    },
    log,
    latency,
    ttsNote,
    dictating: dictation,
    dictationControls: beta ? null : (
      <div className="row dictation-actions">
        <button
          type="button"
          disabled={on}
          onClick={() => {
            stop();
            startLocal(false, true);
          }}
        >
          <Mic /> Dictate message (offline)
        </button>
        {dictation && (
          <>
            <button
              type="button"
              disabled={!recording}
              onClick={() => {
                if (socket.current?.readyState === WebSocket.OPEN) {
                  setRecording(false);
                  status("Finishing dictation");
                  socket.current.send("finish");
                }
              }}
            >
              Finish dictation
            </button>
            <button type="button" onClick={stop}>
              Cancel dictation
            </button>
          </>
        )}
      </div>
    ),
    controls: (
      <div className="voice-control-strip">
        <button
          type="button"
          className={on ? "voice-stop" : "primary"}
          disabled={!on && p.wake && !validWake}
          onClick={on ? stop : start}
        >
          {on ? <Square /> : <Mic />}
          {on ? "Stop listening" : p.wake ? "Start local listening" : "Listen"}
        </button>
        <span className={"voice-state voice-" + voicePhase(state, on)} aria-live="polite">
          <span className="voice-state-dot" aria-hidden="true" />
          <span>{!on && p.wake && !validWake && state === "Idle"
            ? "Enter 2–8 English words in Voice settings."
            : state}</span>
        </span>
        {(state.startsWith("Speaking") || state === "Processing") && (
          <button type="button" className="voice-interrupt" onClick={interrupt} aria-label="Interrupt">
            <VolumeX /> Interrupt
          </button>
        )}
      </div>
    ),
  };
}
