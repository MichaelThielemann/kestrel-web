import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createJiti } from 'jiti'
import { boundaryCast } from '../../app/utils/cast'
import { kestrelAliases } from '../../upgrade/aliases'
import { collectionImageSizeProblems } from '../../collection-image-sizes'
import type { ImageSize } from '../../app/utils/define-image-sizes'

export const COLLECTIONS_UI_ENTRY = 'shared/collections-ui.ts'

type Aliases = Record<string, string>

function loadWithJiti(entry: string, alias: Aliases): Promise<unknown> {
  return createJiti(entry, { alias, moduleCache: false, fsCache: false, interopDefault: true }).import(
    pathToFileURL(entry).href,
  )
}

/**
 * Refuses the build for an image size `shared/collections-ui.ts` names and nothing declares, loading the file
 * with the aliases of the Nuxt config. A file the build cannot load is reported through `warn`; the server checks
 * the names again when it starts. Where `sizes` throws, nothing is checked here: the generated block modules read
 * the same blocks and fail with that error.
 */
export async function assertCollectionImageSizes(
  rootDir: string,
  buildDir: string,
  nuxtAliases: Aliases,
  sizes: () => readonly ImageSize[],
  warn: (message: string) => void,
  load: (entry: string, alias: Aliases) => Promise<unknown> = loadWithJiti,
): Promise<void> {
  const entry = resolve(rootDir, COLLECTIONS_UI_ENTRY)
  if (!existsSync(entry)) return
  let loaded: unknown
  try {
    loaded = await load(entry, { ...nuxtAliases, ...kestrelAliases(rootDir, buildDir) })
  } catch (error) {
    warn(
      `The image sizes named in ${COLLECTIONS_UI_ENTRY} are not checked at build time, the file does not load: ${error instanceof Error ? error.message : String(error)}. Fix: import only what loads without the running app; the server checks the names when it starts.`,
    )
    return
  }
  const ui: unknown = boundaryCast<{ default?: unknown }>(loaded, 'host').default
  if (typeof ui !== 'object' || ui === null) return
  let declared: readonly ImageSize[]
  try {
    declared = sizes()
  } catch {
    return
  }
  const problems = collectionImageSizeProblems(
    boundaryCast<Record<string, unknown>>(ui, 'host'),
    new Set(declared.map((size) => size.name)),
  )
  if (problems.length) throw new Error(problems.join('\n'))
}
