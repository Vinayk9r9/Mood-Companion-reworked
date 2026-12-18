import { useEffect, useRef, useState } from "react";
import { Camera, Mic, Square, Pause, VolumeX } from "lucide-react";
import { Tracker, type Scores, type Pref } from "./core.ts";
export function CameraPanel({
  active,
  setActive,
  visible,
  report,
}: {
  active: boolean;
  setActive: (b: boolean) => void;
  visible: boolean;
  report: (s: string) => void;
}) {
  const video = useRef<HTMLVideoElement>(null),
    tracker = useRef(new Tracker()),
    latest = useRef(report);
  latest.current = report;
  const [msg, message] = useState("Camera off"),
    [stats, setStats] = useState<Scores>({}),
    [box, setBox] = useState<number[]>([]),
    [paused, pause] = useState(false),
    [cal, setCal] = useState(false);
  useEffect(() => {
    let alive = true,
      stream: MediaStream | undefined,
      timer = 0;
    const controller = new AbortController(),
      t = tracker.current;
    function reset(s: string) {
      message(s);
      setStats({});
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
          const res = await fetch("/api/frame", {
            method: "POST",
            body,
            signal: controller.signal,
          });
          if (!res.ok) throw Error();
          const d = await res.json();
          if (!alive) return;
          if (!d.scores) reset(d.message);
          else {
            const label = t.update(d.scores);
            latest.current(label);
            setStats({ ...t.average });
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
  }, [active, paused]);
  useEffect(() => {
    if (!active) {
      pause(false);
      tracker.current.baseline = {};
      setCal(false);
    }
  }, [active]);
  return (
    <section hidden={!visible} className="panel camera">
      <div>
        <div className="preview">
          <video
            ref={video}
            muted
            playsInline
            hidden={(!box.length && !active) || paused}
          />
          {!!box.length && (
            <i
              style={{
                left: 100 * box[0] + "%",
                top: 100 * box[1] + "%",
                width: 100 * box[2] + "%",
                height: 100 * box[3] + "%",
              }}
            />
          )}
          {(!active || paused) && <Camera size={42} />}
        </div>
        <h3>{msg}</h3>
        <div className="row">
          <button className="primary" onClick={() => setActive(!active)}>
            {active ? <Square /> : <Camera />}
            {active ? "Turn off" : "Enable camera"}
          </button>
          {active && (
            <button onClick={() => pause(!paused)}>
              <Pause />
              {paused ? "Resume" : "Pause"}
            </button>
          )}
        </div>
      </div>
      <div>
        <h3>Expression scores</h3>
        <p>
          Use the camera alone. Frames go to your local server for analysis and
          are discarded. Expression estimates can be wrong.
        </p>
        {Object.entries(stats).map(([k, v]) => (
          <div className="meter" key={k}>
            {k}
            <progress value={v} max={1} />
            {Math.round(v * 100)}%
          </div>
        ))}
        <button
          disabled={!cal && tracker.current.count < 4}
          onClick={() => {
            let t = tracker.current;
            t.baseline = cal ? {} : { ...t.average };
            t.clear();
            setCal(!cal);
          }}
        >
          {cal ? "Reset calibration" : "Use current face as neutral"}
        </button>
        <p>
          Relax your face and hold still before calibrating. Calibration lasts
          until you turn off the camera.
        </p>
      </div>
    </section>
  );
}
export function useVoice(p: Pref, run: (q: string) => string) {
  const rec = useRef<any>(null),
    [state, status] = useState("Idle"),
    [log, setLog] = useState<string[]>([]),
    [on, setOn] = useState(false);
  const latest = useRef(run);
  latest.current = run;
  function stop() {
    const r = rec.current;
    rec.current = null;
    r?.abort();
    window.speechSynthesis?.cancel();
    status("Idle");
    setOn(false);
  }
  function send(q: string) {
    if (!q.trim()) return;
    status("Processing");
    let answer = latest.current(q);
    setLog((l) => [...l, "You · " + q, "Companion · " + answer]);
    if (
      p.speak &&
      window.speechSynthesis &&
      !/stop (listening|speaking|talking)/i.test(q)
    ) {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(answer);
      u.lang = p.voice;
      status("Speaking");
      u.onend = u.onerror = () => status(rec.current ? "Listening" : "Idle");
      window.speechSynthesis.speak(u);
    } else status(rec.current ? "Listening" : "Idle");
  }
  function start() {
    stop();
    const R =
      (window as any).SpeechRecognition ||
      (window as any).webkitSpeechRecognition;
    if (!R) return status("Speech unavailable · type instead");
    const r = new R();
    rec.current = r;
    r.lang = p.voice;
    r.continuous = p.wake;
    r.onresult = (e: any) => {
      if (rec.current !== r || window.speechSynthesis?.speaking) return;
      const q = e.results[e.resultIndex][0].transcript.trim();
      if (!p.wake || /^hey[, ]+mood companion|stop listening/i.test(q))
        send(q.replace(/^hey[, ]+mood companion[, ]*/i, ""));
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
      status(p.wake ? "Listening for wake phrase" : "Listening");
    } catch {
      stop();
      status("Mic unavailable");
    }
  }
  useEffect(() => stop, []);
  return {
    on,
    state,
    send,
    stop,
    log,
    controls: (
      <div className="row">
        <button className="primary" onClick={on ? stop : start}>
          <Mic />
          {on ? "Stop listening" : "Listen"}
        </button>
        <span aria-live="polite">{state}</span>
        {(on || state === "Speaking") && (
          <>
            <span className="wave">▎▍▊▍▎</span>
            <button onClick={stop} aria-label="Interrupt">
              <VolumeX />
            </button>
          </>
        )}
      </div>
    ),
  };
}
