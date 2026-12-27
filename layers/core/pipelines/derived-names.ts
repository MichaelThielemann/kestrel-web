import type { PresetSink } from './checkPreset'

/** What the name of a pipeline starts with that is derived for the entries of an import, an export or an action on many entries. */
export type DerivedPrefix = 'import' | 'export' | 'bulk'

/** A derived pipeline with the pipeline it comes from and, as a message says it, what that one belongs to. */
export interface DerivedPipeline {
  pipeline: string
  source: string
  owner: string
}

/**
 * The name of the pipeline derived from `source`: letters and digits only, as the modules that run these pipelines demand,
 * with a capital after each separator, such as `importCreateCaseStudies` from `createCase_studies`.
 */
export function derivedPipelineName(prefix: DerivedPrefix, source: string): string {
  return (
    prefix +
    source
      .split(/[^A-Za-z0-9]+/)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join('')
  )
}

/** Reports every pair of owners of which two pipelines would get the same derived name: only one of the two could run. */
export function checkDerivedNames(derived: readonly DerivedPipeline[], sink: PresetSink): void {
  const first = new Map<string, DerivedPipeline>()
  const clashes = new Map<string, { owners: [string, string]; pipelines: string[] }>()
  for (const entry of derived) {
    const holder = first.get(entry.pipeline)
    if (holder === undefined) first.set(entry.pipeline, entry)
    if (holder === undefined || holder.source === entry.source) continue
    const key = `${holder.owner}\n${entry.owner}`
    const clash = clashes.get(key) ?? { owners: [holder.owner, entry.owner], pipelines: [] }
    clash.pipelines.push(entry.pipeline)
    clashes.set(key, clash)
  }
  for (const { owners, pipelines } of clashes.values()) {
    sink.report({
      code: 'preset/derived-name-taken',
      pipeline: pipelines[0],
      message: `preset: ${owners[0]} and ${owners[1]} get the same name for the pipelines that import, export or change many entries (${pipelines.map((name) => `"${name}"`).join(', ')}), because these names leave out the underscores of a collection's name – rename one of them, or turn off the features "transfer" and "bulk"`,
    })
  }
}
