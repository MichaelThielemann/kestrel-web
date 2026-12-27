import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createJiti } from 'jiti'
import { effectiveModuleConfig } from '@michaelthielemann/kestrel'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import type { OpsBlobArea, OpsFacts } from '@michaelthielemann/kestrel-upgrade/plugin'
import { isRecord } from '../pipelines/module-config'
import { kestrelAliases } from './aliases'
import { CAPTURE_WRAPPER, resolveModuleFile } from './load'

const CONFIG_FILE = 'kestrel.config.ts'
const MODEL_FILE = 'shared/model.ts'
const EXPORT = 'blobAreas'
const NO_MIGRATIONS = fileURLToPath(new URL('./noMigrations.ts', import.meta.url))

type Entry = Parameters<typeof effectiveModuleConfig>[0] & { use: string }

class Unreadable extends Error {}

async function from<T>(source: string, read: () => Promise<T>): Promise<T> {
  try {
    return await read()
  } catch (cause) {
    if (cause instanceof Unreadable) throw cause
    throw new Unreadable(
      `${source}: ${(cause instanceof Error ? cause.message : String(cause)).replace(/\s+/g, ' ').trim()}`,
      { cause },
    )
  }
}

const isEntry = (value: unknown): value is Entry => isRecord(value) && typeof value.use === 'string'

const isAreaFunction = (value: unknown): value is (config: unknown) => unknown => typeof value === 'function'

const isText = (value: unknown): value is string => typeof value === 'string' && value !== ''

function areasOf(value: unknown, source: string): OpsBlobArea[] {
  const areas = (Array.isArray(value) ? value : [undefined]).map((area: unknown): OpsBlobArea | undefined => {
    if (!isRecord(area)) return undefined
    const { prefix, rest, role, module = source } = area
    if (!isText(prefix) || !isText(role) || !isText(module)) return undefined
    if (rest === undefined) return { prefix, role, module }
    return typeof rest === 'string' ? { prefix, rest, role, module } : undefined
  })
  if (!areas.every((area) => area !== undefined))
    throw new Unreadable(`${source}: ${EXPORT} must be a list of { prefix, role } with a text in each`)
  return areas
}

async function collected(root: string): Promise<{ areas: OpsBlobArea[]; unfound: string[] }> {
  const aliases = {
    ...kestrelAliases(root, join(root, '.nuxt')),
    '#kestrel/pipelines': CAPTURE_WRAPPER,
    '#kestrel/migrations': NO_MIGRATIONS,
    '~~/': `${root}/`,
    '@@/': `${root}/`,
  }
  const jiti = createJiti(pathToFileURL(join(root, CONFIG_FILE)).href, {
    alias: aliases,
    moduleCache: false,
    fsCache: false,
    interopDefault: true,
  })
  const load = async (file: string): Promise<Record<string, unknown>> =>
    boundaryCast<Record<string, unknown>>(await jiti.import<unknown>(pathToFileURL(file).href), 'host')

  const project = await from(CONFIG_FILE, () => load(join(root, CONFIG_FILE)))
  const modules = isRecord(project.default) ? project.default.modules : undefined
  if (!Array.isArray(modules) || !modules.every(isEntry))
    throw new Unreadable(`${CONFIG_FILE}: the default export lists no modules`)

  const areas: OpsBlobArea[] = []
  const unfound: string[] = []
  for (const entry of modules) {
    const file = resolveModuleFile(root, entry.use)
    if (file === undefined) {
      unfound.push(entry.use)
      continue
    }
    const named = await from(entry.use, async () => {
      const areasFor = (await load(file))[EXPORT]
      return isAreaFunction(areasFor) ? areasFor(effectiveModuleConfig(entry) ?? {}) : []
    })
    areas.push(...areasOf(named, entry.use))
  }
  const model = existsSync(join(root, MODEL_FILE)) ? await from(MODEL_FILE, () => load(join(root, MODEL_FILE))) : {}
  for (const [source, exported] of [
    [MODEL_FILE, model[EXPORT]],
    [CONFIG_FILE, project[EXPORT]],
  ] as const)
    if (exported !== undefined) areas.push(...areasOf(exported, source))
  return { areas, unfound: unfound.filter((use) => !areas.some((area) => area.module === use)) }
}

/**
 * The parts of the blob store the project at `root` writes to: what the `blobAreas` export of every module that
 * `kestrel.config.ts` lists answers for the settings of its entry, and the areas `shared/model.ts` and
 * `kestrel.config.ts` name in an export `blobAreas` of their own, for modules of the project. The configuration is read
 * in place, without the build directory, with an empty list of content migrations and also when the preset refuses its
 * pipelines. When it cannot be read, the answer is `blobAreasProblem` with the file or module and the reason. A module
 * no file is found for is named there as well, beside the areas of the others, unless the project names an area with
 * its `use` as `module`. Nothing for a directory without `kestrel.config.ts`.
 */
export async function projectBlobAreas(root: string): Promise<Pick<OpsFacts, 'blobAreas' | 'blobAreasProblem'>> {
  if (!existsSync(join(root, CONFIG_FILE))) return {}
  try {
    const { areas, unfound } = await collected(root)
    return {
      blobAreas: areas,
      ...(unfound.length === 0
        ? {}
        : {
            blobAreasProblem: `${CONFIG_FILE}: neither the project nor the layer finds the module ${unfound.join(' or ')}, and no entry of ${EXPORT} names it`,
          }),
    }
  } catch (cause) {
    return { blobAreasProblem: cause instanceof Error ? cause.message : String(cause) }
  }
}
