import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowDown, MessageCircle } from "lucide-react";

export function ChatTranscript({log, pending, children, onPrompt}: {
  log: string[]; pending: boolean; children?: ReactNode; onPrompt?: (text: string) => void;
}) {
  const area = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const [atLatest, setAtLatest] = useState(true);
  function jumpToLatest() {
    const node = area.current;
    if (node) node.scrollTop = node.scrollHeight;
    follow.current = true;
    setAtLatest(true);
  }
  useEffect(() => {
    if (follow.current) jumpToLatest();
  }, [log, pending]);
  useEffect(() => {
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => {
      if (follow.current) jumpToLatest();
    }) : null;
    if (content.current) observer?.observe(content.current);
    return () => observer?.disconnect();
  }, []);
  return (
    <div className="chat-scroll-shell">
      <div ref={area} className="chat-transcript" onScroll={() => {
        const node = area.current;
        if (!node) return;
        const nearBottom = node.scrollHeight - node.scrollTop - node.clientHeight < 90;
        follow.current = nearBottom;
        setAtLatest(nearBottom);
      }}>
        <div ref={content} className="chat-scroll-content">
          <div role="log" aria-label="Conversation" aria-live="polite" className="chat-messages">
            {!log.length && <div className="chat-empty">
              <MessageCircle aria-hidden="true" />
              <p>Type or dictate a message to start.</p>
              {onPrompt && <div className="chat-empty-prompts">
                {["Recommend some music", "Suggest a movie", "Suggest an activity"].map(prompt =>
                  <button type="button" key={prompt} onClick={() => onPrompt(prompt)}>{prompt}</button>)}
              </div>}
            </div>}
            {log.map((message, i) => {
              const user = message.startsWith("You · ");
              const prefix = user ? "You · " : message.startsWith("Companion · ") ? "Companion · " : "";
              return <div key={i} className={"chat-bubble " + (user ? "chat-user" : "chat-reply")}>
                <p>{prefix && <span className="chat-speaker">{prefix}</span>}{message.slice(prefix.length)}</p>
              </div>;
            })}
            {pending && <small className="chat-pending"><span className="chat-pending-dot" aria-hidden="true" />Preparing response…</small>}
          </div>
          {children}
        </div>
      </div>
      {!atLatest && <button type="button" className="chat-jump" onClick={jumpToLatest}>
        <ArrowDown /> Latest message
      </button>}
    </div>
  );
}
