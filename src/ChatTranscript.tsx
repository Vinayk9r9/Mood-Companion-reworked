import { useEffect, useRef, type ReactNode } from "react";

export function ChatTranscript({log, pending, children}: {log: string[]; pending: boolean; children?: ReactNode}) {
  const area = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  useEffect(() => {
    const node = area.current;
    if (node && follow.current) node.scrollTop = node.scrollHeight;
  }, [log, pending]);
  return (
    <div ref={area} className="chat-transcript" onScroll={e => {
        const node = e.currentTarget;
        follow.current = node.scrollHeight - node.scrollTop - node.clientHeight < 90;
      }}>
      <div role="log" aria-label="Conversation" aria-live="polite" className="chat-messages">
      {!log.length && <p className="chat-empty">Type or dictate a message to start.</p>}
      {log.map((message, i) => (
        <div key={i} className={"chat-bubble " + (message.startsWith("You · ") ? "chat-user" : "chat-reply")}>
          <p>{message}</p>
        </div>
      ))}
      {pending && <small className="chat-pending">Preparing response…</small>}
      </div>
      {children}
    </div>
  );
}
