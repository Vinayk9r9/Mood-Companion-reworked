export type PopupPosition = { x: number; y: number };
export type PopupSize = { width: number; height: number };
export type PopupViewport = PopupSize & PopupPosition;

// Keep the entire popup in the visible viewport whenever it fits.
export function clampPopup(position: PopupPosition, size: PopupSize, viewport: PopupViewport, margin = 8): PopupPosition {
  const axis = (value: number, origin: number, span: number, extent: number) => {
    const min = origin + Math.min(margin, Math.max(0, (span - extent) / 2));
    const max = Math.max(min, origin + span - extent - margin);
    return Math.min(max, Math.max(min, value));
  };
  return {
    x: axis(position.x, viewport.x, viewport.width, size.width),
    y: axis(position.y, viewport.y, viewport.height, size.height),
  };
}
