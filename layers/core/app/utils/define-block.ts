import type { LayoutNode, Localized } from "../types/kestrel";
import type { ImageSizeDecl } from "./define-image-sizes";

export interface BlockMeta {
  label?: Localized;
  description?: Localized;
  slots?: string[];
  /** Editor-facing name per slot, by slot name. A slot without an entry shows its humanized name; `default` shows none. */
  slotLabels?: Record<string, Localized>;
  icon?: string;
  image?: string;
  imageSizes?: Omit<ImageSizeDecl, "label">[];
  tags?: string[];
  fieldLayout?: LayoutNode[];
}

export function defineBlock<T extends BlockMeta>(meta: T): T {
  return meta;
}
