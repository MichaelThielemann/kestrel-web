import type { BlockNode, PageSeo, PublicPageDocument } from "#kestrel-core/app/types/api";
import { boundaryCast } from "#kestrel/cast";

export const PREVIEW_PREFIX = "kestrel:preview:";

export interface PreviewDocument {
  id: string
  slug: string | null
  title: string | null
  body: BlockNode[] | null
  seo: PageSeo | null
  layout: string | null
  [field: string]: unknown
}

export interface PreviewSnapshot {
  document: PreviewDocument
  locale: string
  /** The collection the previewed document belongs to; `pages` when absent. */
  collection?: string
  /** Renders the embedded page without block selection and hover marking. */
  readOnly?: boolean
  /** The names of the blocks, for the mark of one that fails to render; their language is the one the preview speaks to the editor in. */
  blockNames?: PreviewBlockNames
}

/** The names of blocks in the language `lang`: the labels of the block types by type, and by id what the preview calls each block of the document. */
export interface PreviewBlockNames {
  lang: string
  byType: Record<string, string>
  byId?: Record<string, string>
  /** By id, the accessible name of the button that selects the block. */
  markers?: Record<string, string>
}

export function buildPreviewDocument(
  base: Pick<PreviewDocument, "id" | "slug" | "title" | "body" | "seo" | "layout">,
  fieldNames: string[],
  values: Record<string, unknown>,
): PreviewDocument {
  const document: PreviewDocument = { ...base };
  for (const name of fieldNames) document[name] = values[name];
  return document;
}

export function previewPageDocument(document: PreviewDocument): PublicPageDocument {
  return { ...document, status: null, shareImage: null };
}

export function previewKey(pageId: string | null | undefined): string {
  const trimmed = (pageId ?? "").trim();
  return trimmed || "new";
}

export function previewStorageKey(key: string): string {
  return `${PREVIEW_PREFIX}${key}`;
}

export function previewChannelName(key: string): string {
  return `${PREVIEW_PREFIX}${key}`;
}

export function previewTabPath(key: string): string {
  return `/_preview/${key}`;
}

export function publishPreview(key: string, snapshot: PreviewSnapshot): void {
  if (typeof window === "undefined") return;
  let serialized: string;
  try {
    serialized = JSON.stringify(snapshot);
  } catch {
    return;
  }
  try {
    window.sessionStorage.setItem(previewStorageKey(key), serialized);
  } catch {
    return;
  }
  if (typeof BroadcastChannel === "undefined") return;
  const channel = new BroadcastChannel(previewChannelName(key));
  channel.postMessage(serialized);
  channel.close();
}

export function readPreviewSnapshot(key: string): PreviewSnapshot | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(previewStorageKey(key));
    return raw ? boundaryCast<PreviewSnapshot>(JSON.parse(raw), "json") : null;
  } catch {
    return null;
  }
}

export function subscribePreview(key: string, onUpdate: (snapshot: PreviewSnapshot) => void): () => void {
  if (typeof BroadcastChannel === "undefined") return () => {};
  const channel = new BroadcastChannel(previewChannelName(key));
  const handler = (e: MessageEvent<string>) => {
    try {
      onUpdate(boundaryCast<PreviewSnapshot>(JSON.parse(e.data), "json"));
    } catch {
      return;
    }
  };
  channel.addEventListener("message", handler);
  return () => {
    channel.removeEventListener("message", handler);
    channel.close();
  };
}
