import { boundaryCast } from "#kestrel/cast";

export type PreviewMessage =
  | { type: "kestrel-preview:select"; id: string | null }
  | { type: "kestrel-preview:selected"; id: string | null; label?: string }
  | { type: "kestrel-preview:ready" }
  | { type: "kestrel-preview:zoom"; scale: number }

export function selectMessage(id: string | null): PreviewMessage {
  return { type: "kestrel-preview:select", id };
}

/** Tells the embedded page which block is selected; `label` is the text the page draws on the selection frame. */
export function selectedMessage(id: string | null, label?: string): PreviewMessage {
  return label === undefined ? { type: "kestrel-preview:selected", id } : { type: "kestrel-preview:selected", id, label };
}

export function readyMessage(): PreviewMessage {
  return { type: "kestrel-preview:ready" };
}

/** Tells the embedded page how far the host scales it down, so frames drawn inside it can stay visible. */
export function zoomMessage(scale: number): PreviewMessage {
  return { type: "kestrel-preview:zoom", scale };
}

function isPreviewMessage(value: unknown): value is PreviewMessage {
  if (!value || typeof value !== "object") return false;
  const v = boundaryCast<Record<string, unknown>>(value, "dom");
  switch (v.type) {
    case "kestrel-preview:select":
      return v.id === null || typeof v.id === "string";
    case "kestrel-preview:selected":
      return (v.id === null || typeof v.id === "string") && (v.label === undefined || typeof v.label === "string");
    case "kestrel-preview:ready":
      return true;
    case "kestrel-preview:zoom":
      return typeof v.scale === "number" && Number.isFinite(v.scale) && v.scale > 0;
    default:
      return false;
  }
}

export function parsePreviewMessage(event: MessageEvent, expectedOrigin: string): PreviewMessage | null {
  if (event.origin !== expectedOrigin) return null;
  return isPreviewMessage(event.data) ? event.data : null;
}
