import { isAtomicGroup } from '@michaelthielemann/kestrel/definePipeline'
import { collectionPipelines, type CollectionModel, type CollectionPipelineUi } from './collections'
import { SETTINGS_PIPELINES } from './base'
import type { PresetEntry } from './compose'
import type { PresetSink } from './checkPreset'

interface Problem {
  message: string
  hint: string
}

const ONLY_SINGLES = 'name single collections only, such as "settings"'

function problemOf(name: string, model: CollectionModel | undefined): Problem | undefined {
  if (name === 'redirects') return { message: 'whose rules have no languages', hint: ONLY_SINGLES }
  if (model === undefined) {
    return name === 'settings'
      ? { message: 'which is missing from the collections option', hint: 'pass your contentTypes as collections' }
      : { message: 'which is no collection', hint: ONLY_SINGLES }
  }
  return model.kind === 'multi' ? { message: 'which is a list collection', hint: ONLY_SINGLES } : undefined
}

const isFiltered = (step: PresetEntry, name: string): boolean =>
  !isAtomicGroup(step) &&
  step.startsWith(`content.get:${name}?`) &&
  step
    .slice(`content.get:${name}?`.length)
    .split('&')
    .some((part) => part !== 'fallback=true')

function readProblem(
  name: string,
  read: string,
  entries: readonly PresetEntry[] | undefined,
  excluded: ReadonlySet<string>,
): Problem | undefined {
  if (entries === undefined || excluded.has(read)) {
    return {
      message: `whose public read "${read}" is excluded, so the option has no effect there`,
      hint: `leave "${name}" out of singlesWithFallback, or "${read}" out of exclude`,
    }
  }
  return entries.some((step) => isFiltered(step, name))
    ? {
        message: 'whose public read is filtered by the publication state, and a filtered read takes no fallback',
        hint: `leave "${name}" out of singlesWithFallback`,
      }
    : undefined
}

function withFallback(step: string, name: string): string {
  const base = `content.get:${name}`
  if (step === base) return `${base}?fallback=true`
  return step.startsWith(`${base}?`) ? `${step}&fallback=true` : step
}

/**
 * Adds `?fallback=true` to the public read of every single collection `names` holds. The editor reads stay as they
 * are: they fill the form of a language, and a text of the default language shown there would be saved as its own.
 */
export function withSinglesFallingBack(
  pipelines: Record<string, PresetEntry[]>,
  names: readonly string[],
  collections: Record<string, CollectionModel>,
  {
    collectionsUi,
    excluded,
  }: { collectionsUi: Record<string, CollectionPipelineUi> | undefined; excluded: ReadonlySet<string> },
  sink: PresetSink,
): Record<string, PresetEntry[]> {
  const result = { ...pipelines }
  const report = (name: string, { message, hint }: Problem) =>
    sink.report({
      code: 'preset/single-fallback',
      message: `preset: singlesWithFallback names "${name}", ${message}`,
      hint,
    })
  for (const name of new Set(names)) {
    const model = collections[name]
    const problem = problemOf(name, model)
    if (problem !== undefined || model === undefined) {
      if (problem !== undefined) report(name, problem)
      continue
    }
    const read =
      name === 'settings' ? SETTINGS_PIPELINES.get : collectionPipelines(name, model, collectionsUi?.[name]).get?.name
    if (read === undefined) continue
    const found = readProblem(name, read, result[read], excluded)
    if (found !== undefined) {
      report(name, found)
      continue
    }
    result[read] = result[read]?.map((entry) => (isAtomicGroup(entry) ? entry : withFallback(entry, name))) ?? []
  }
  return result
}
