export interface ManifestChunk {
  file?: string
  isEntry?: boolean
  prefetch?: boolean
  imports?: string[]
  dynamicImports?: string[]
  css?: string[]
  assets?: string[]
}

type Manifest = Record<string, ManifestChunk>

function closure(
  manifest: Manifest,
  roots: Iterable<string>,
  follow: (from: string, to: string) => boolean,
): Set<string> {
  const reached = new Set<string>()
  const pending = [...roots]
  for (let key = pending.pop(); key !== undefined; key = pending.pop()) {
    const chunk = manifest[key]
    if (chunk === undefined || reached.has(key)) continue
    reached.add(key)
    for (const next of [...(chunk.imports ?? []), ...(chunk.css ?? []), ...(chunk.assets ?? [])]) pending.push(next)
    for (const next of chunk.dynamicImports ?? []) if (follow(key, next)) pending.push(next)
  }
  return reached
}

/**
 * The dynamic import targets that lead into the admin: the admin pages themselves, and every target whose static
 * imports load a chunk holding admin code (`adminFiles`, by output file name) that the entries do not already load.
 */
export function adminRoots(
  manifest: Manifest,
  adminPages: Iterable<string>,
  adminFiles: ReadonlySet<string>,
): Set<string> {
  const entries = Object.keys(manifest).filter((key) => manifest[key]?.isEntry)
  const loadedByEntries = closure(manifest, entries, () => false)
  const roots = new Set(adminPages)
  for (const chunk of Object.values(manifest)) {
    for (const target of chunk.dynamicImports ?? []) {
      if (roots.has(target)) continue
      const loaded = closure(manifest, [target], () => false)
      if ([...loaded].some((key) => !loadedByEntries.has(key) && adminFiles.has(manifest[key]?.file ?? '')))
        roots.add(target)
    }
  }
  return roots
}

/**
 * Turns prefetch off for every manifest entry that no public entry point reaches.
 *
 * `publicRoots` are entry points besides the manifest's own entries (public pages, whose dynamic imports Nuxt drops
 * from the entry). A dynamic import into one of `admin` is not followed; static imports, stylesheets and assets always
 * are. Returns the keys it turned off.
 */
export function disableAdminOnlyPrefetch(
  manifest: Manifest,
  publicRoots: Iterable<string>,
  admin: ReadonlySet<string>,
): string[] {
  const entries = Object.keys(manifest).filter((key) => manifest[key]?.isEntry)
  const reached = closure(manifest, [...entries, ...publicRoots], (_from, to) => !admin.has(to))
  const disabled: string[] = []
  for (const [key, chunk] of Object.entries(manifest)) {
    if (reached.has(key) || chunk.prefetch === false) continue
    chunk.prefetch = false
    disabled.push(key)
  }
  return disabled
}
