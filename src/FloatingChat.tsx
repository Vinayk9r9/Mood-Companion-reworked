import { useLayoutEffect, useRef, useState, type ReactNode, type PointerEvent } from "react";
import { GripHorizontal, Maximize2, X } from "lucide-react";
import { clampPopup, type PopupPosition, type PopupViewport } from "./popupPosition.ts";

function viewport(): PopupViewport {
  const v = window.visualViewport;
  return {x: v?.offsetLeft ?? 0, y: v?.offsetTop ?? 0,
    width: v?.width ?? window.innerWidth, height: v?.height ?? window.innerHeight};
}

export function FloatingChat({children, position, onPosition, onClose, onExpand}: {
  children: ReactNode;
  position: PopupPosition | null;
  onPosition: (value: PopupPosition) => void;
  onClose: () => void;
  onExpand: () => void;
}) {
  const panel = useRef<HTMLElement>(null);
  const current = useRef(position);
  current.current = position;
  const [bounds, setBounds] = useState(viewport);
  const [moving, setMoving] = useState(false);
  const drag = useRef<{id: number; dx: number; dy: number} | null>(null);

  function move(next: PopupPosition) {
    const rect = panel.current?.getBoundingClientRect();
    if (!rect) return;
    const clamped = clampPopup(next, rect, viewport());
    if (current.current?.x === clamped.x && current.current?.y === clamped.y) return;
    current.current = clamped;
    onPosition(clamped);
  }

  useLayoutEffect(() => {
    function fit() {
      const view = viewport();
      setBounds(old => old.x === view.x && old.y === view.y && old.width === view.width && old.height === view.height ? old : view);
      const rect = panel.current?.getBoundingClientRect();
      if (rect) move(current.current ?? {x: rect.left, y: rect.top});
    }
    fit();
    panel.current?.querySelector("textarea")?.focus({preventScroll: true});
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(fit) : null;
    if (panel.current) observer?.observe(panel.current);
    window.addEventListener("resize", fit);
    window.visualViewport?.addEventListener("resize", fit);
    window.visualViewport?.addEventListener("scroll", fit);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", fit);
      window.visualViewport?.removeEventListener("resize", fit);
      window.visualViewport?.removeEventListener("scroll", fit);
    };
  }, []);

  function down(event: PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0 || drag.current) return;
    const rect = panel.current?.getBoundingClientRect();
    if (!rect) return;
    drag.current = {id: event.pointerId, dx: event.clientX - rect.left, dy: event.clientY - rect.top};
    event.currentTarget.setPointerCapture(event.pointerId);
    setMoving(true);
    event.preventDefault();
  }
  function end(event: PointerEvent<HTMLButtonElement>) {
    if (drag.current?.id !== event.pointerId) return;
    drag.current = null;
    setMoving(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
  }
  function reset() {
    const rect = panel.current?.getBoundingClientRect();
    if (!rect) return;
    const v = viewport();
    move({x: v.x + v.width - rect.width - 20, y: v.y + v.height - rect.height - (v.width <= 840 ? 140 : 82)});
  }

  return (
    <section ref={panel} className={"chat-popup panel" + (moving ? " chat-moving" : "")}
      role="region" aria-label="Assistant popup"
      style={{
        ...(position ? {left: position.x, top: position.y, right: "auto", bottom: "auto"} : {}),
        maxWidth: Math.max(0, bounds.width - 16), maxHeight: Math.max(0, bounds.height - 16),
      }}>
      <div className="chat-popup-heading">
        <button type="button" className="chat-drag-handle" aria-label="Move assistant popup"
          title="Drag to move. Arrow keys also move it; double-click to reset."
          onPointerDown={down}
          onPointerMove={event => {
            const d = drag.current;
            if (d && d.id === event.pointerId) move({x: event.clientX - d.dx, y: event.clientY - d.dy});
          }}
          onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}
          onDoubleClick={reset}
          onKeyDown={event => {
            const rect = panel.current?.getBoundingClientRect();
            if (!rect) return;
            const n = event.shiftKey ? 50 : 20;
            const offsets: Record<string, [number, number]> = {
              ArrowLeft: [-n, 0], ArrowRight: [n, 0], ArrowUp: [0, -n], ArrowDown: [0, n],
            };
            const offset = offsets[event.key];
            if (offset) {
              event.preventDefault();
              move({x: rect.left + offset[0], y: rect.top + offset[1]});
            } else if (event.key === "Home") {
              event.preventDefault();
              reset();
            }
          }}>
          <GripHorizontal size={18} /> Assistant
        </button>
        <button type="button" className="chat-icon-button" aria-label="Full assistant" title="Full assistant" onClick={onExpand}><Maximize2 size={17} /></button>
        <button type="button" className="chat-icon-button" aria-label="Close assistant popup" title="Close" onClick={onClose}><X size={18} /></button>
      </div>
      {children}
    </section>
  );
}
