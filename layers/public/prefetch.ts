export interface ManifestChunk {
  src?: string;
  imports?: string[];
  prefetch?: boolean;
}

/**
 * Turns prefetch off for the chunks whose source `isRare` names and for everything they import, so a visitor's browser
 * loads them only when a page asks for them. A chunk a page needs anyway is preloaded with it and stays so.
 */
export function loadOnDemand(manifest: Record<string, ManifestChunk>, isRare: (src: string) => boolean): void {
  const pending = Object.keys(manifest).filter((key) => isRare(manifest[key]?.src ?? ""));
  const seen = new Set<string>();
  for (let key = pending.pop(); key !== undefined; key = pending.pop()) {
    const chunk = manifest[key];
    if (chunk === undefined || seen.has(key)) continue;
    seen.add(key);
    chunk.prefetch = false;
    pending.push(...(chunk.imports ?? []));
  }
}
