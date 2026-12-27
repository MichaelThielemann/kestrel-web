import { OMIT_HIDDEN_BLOCKS_STEP } from '@michaelthielemann/kestrel-contracts/helpers/blocks'
import { DROP_UNDECLARED_STEP } from '@michaelthielemann/kestrel-contracts/helpers/declared'
import { storesJson } from '../body-schema'
import type { PresetEntry } from './compose'
import type { CollectionModel } from './collections'
import {
  blockReads,
  readsCollection,
  type HiddenBlockFinding,
  type HiddenBlockFindings,
  type HiddenBlockOptions,
} from './hidden-blocks'

/** The step that leaves out of a read of `collection` what its schemas no longer declare. */
export function dropUndeclaredStep(collection: string): string {
  return `${DROP_UNDECLARED_STEP}:${collection}`
}

function readsByCollection({ collections, collectionsUi }: HiddenBlockOptions) {
  return Object.entries(collections).map(([name, model]: [string, CollectionModel]) => ({
    name,
    model,
    storesJson: Object.values(model.fields).some(storesJson),
    reads: blockReads(name, model, collectionsUi),
  }))
}

/**
 * `pipelines` with `content.dropUndeclared` in every public read of a collection with a `json` field, the settings
 * included: right after the read step and behind `site.omitHiddenBlocks`, which has to see the mark of a hidden block
 * before anything is taken out.
 */
export function withUndeclaredDropped(
  pipelines: Record<string, PresetEntry[]>,
  options: HiddenBlockOptions,
): Record<string, PresetEntry[]> {
  const result = { ...pipelines }
  for (const { name, reads, storesJson: json } of readsByCollection(options)) {
    if (!json) continue
    for (const pipeline of reads.public) {
      const entries = result[pipeline]
      const read = entries?.findIndex((entry) => readsCollection(entry, name)) ?? -1
      if (entries === undefined || read === -1) continue
      const next = entries[read + 1]
      const at = typeof next === 'string' && next.startsWith(`${OMIT_HIDDEN_BLOCKS_STEP}:`) ? read + 2 : read + 1
      result[pipeline] = entries.toSpliced(at, 0, dropUndeclaredStep(name))
    }
  }
  return result
}

/**
 * The findings for composed `pipelines` (name to flat step specs, after overrides and excludes): a public read that
 * delivers what the schemas no longer declare (a warning), a read the editor loads from that leaves it out (a problem), and
 * a single collection without the read the editor loads it from, which opens view only (a warning).
 */
export function undeclaredContentFindings(
  pipelines: Readonly<Record<string, readonly string[]>>,
  options: HiddenBlockOptions,
): Pick<HiddenBlockFindings, 'problems' | 'warnings'> {
  const problems: HiddenBlockFinding[] = []
  const warnings: HiddenBlockFindings['warnings'] = []
  for (const { name, model, reads, storesJson: json } of readsByCollection(options)) {
    const step = dropUndeclaredStep(name)
    for (const pipeline of json ? reads.public : []) {
      if (pipelines[pipeline] === undefined || pipelines[pipeline].includes(step)) continue
      warnings.push({
        code: 'preset/undeclared-content-delivered',
        pipeline,
        message: `preset: pipeline "${pipeline}" reads collection "${name}" without "${step}", so visitors get the blocks and fields a schema no longer declares`,
        hint: `run "${step}" right after the read step, behind site.omitHiddenBlocks and before site.resolveLinks and authz.fields`,
      })
    }
    for (const pipeline of reads.editor) {
      if (pipelines[pipeline]?.includes(step) !== true) continue
      problems.push({
        code: 'preset/undeclared-content-editor-read',
        pipeline,
        message: `preset: pipeline "${pipeline}" is a read the editor loads collection "${name}" from, and it runs "${DROP_UNDECLARED_STEP}" – a save would delete what the schemas no longer declare, and nobody would be asked; remove the step from this pipeline`,
      })
    }
    if (
      model.kind !== 'single' ||
      reads.load === undefined ||
      pipelines[reads.load] !== undefined ||
      !reads.public.some((pipeline) => pipelines[pipeline] !== undefined)
    )
      continue
    warnings.push({
      code: 'preset/editor-read-missing',
      message: `preset: collection "${name}" runs without pipeline "${reads.load}", so the editor could only load what visitors get, and a save would delete the rest: the admin opens it view only for everyone, admins included`,
      hint: `keep "${reads.load}" in the preset`,
    })
  }
  return { problems, warnings }
}
