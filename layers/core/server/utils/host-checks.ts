import type { BootProblem, Manifest } from '@michaelthielemann/kestrel'
import type { HostProblem } from '@michaelthielemann/kestrel-upgrade/plugin'
import type { WorkflowUi } from '../../collections-ui/workflow'
import { adminBootstrapProblem } from './admin-bootstrap'
import { fieldGrantHint } from './field-grant-hint'
import { pipelineEntryHint } from './pipeline-entry-hint'
import { projectMediaPathProblems } from './media-paths'
import type { ConfigEntry, ModulesByUse } from './modules'
import { siteDataProblem, type SiteData } from './site-data'
import { siteModelProblem, type SiteModel } from './site-model'
import { projectStatusFilter, type PipelineShape } from './status-filter'
import { projectLinkCheckFailure } from './link-checks'
import { dateRangeSchemaFailure } from './date-range-checks'
import { collectionZoneFieldProblems, type FieldTypes, type FieldTypesModel } from '../../field-types'
import { unjudgedPipelineWarnings } from '../../pipelines/live-writes'
import { bootedPageFallbackProblems } from '../../pipelines/page-fallback'

const OWNER = 'kestrel-web'

export interface LayerHostCheckInput {
  configModules: readonly ConfigEntry[]
  modules: ModulesByUse
  pipelines: readonly PipelineShape[]
  siteModel?: SiteModel
  /** The project's `shared/data.ts`; without it, as when that file fails to load, it is not compared with the data files. */
  siteData?: SiteData
  collectionsUi: Record<string, WorkflowUi>
  /** The project's `contentTypes` from `shared/model.ts`; without them the date range schemas are not compared. */
  contentTypes?: Record<string, FieldTypesModel>
  /** The project's own field types from `shared/field-types.ts`; without them, as when that file fails to load, the date range schemas are not compared. */
  fieldTypes?: FieldTypes
  /** The `fieldLayout` problems of the collections UI, each of which stops the boot. */
  layoutProblems?: readonly string[]
  /** The `fieldLayout` gaps of the project's blocks, each of which fails the build. */
  blockLayoutProblems?: readonly string[]
  /** The block schema's departure from the project's lock file, which fails `nuxt build` unless released. */
  blockLockProblems?: readonly string[]
  /** The lock file is behind the blocks, which only a newer migration file holds up. */
  blockLockWarnings?: readonly string[]
  presetProblems: readonly { code: string; pipeline?: string; message: string; hint?: string }[]
  /** The preset's warnings, which `definePreset()` keeps as boot warnings without stopping. */
  presetWarnings?: readonly { code: string; pipeline?: string; message: string; hint?: string }[]
  bootErrors: readonly BootProblem[]
  /** The checked engine's manifest; absent when the boot check stopped before it resolved the modules. */
  manifest?: Manifest
  /** Whether every module and pipeline was checked, so the manifest lists every step and pipeline. */
  complete: boolean
}

function error(code: string, reason: string, extra: Partial<HostProblem> = {}): HostProblem {
  return { code, severity: 'error', owner: OWNER, reason, ...extra }
}

function guarded(code: string, check: () => HostProblem[]): HostProblem[] {
  try {
    return check()
  } catch (err) {
    return [error(code, err instanceof Error ? err.message : String(err))]
  }
}

/**
 * What the layer's server checks at boot beyond kestrel's own `boot()`, computed from a boot check instead
 * of a running server: the preset's composition problems and warnings, `shared/model` against `site-default`, `shared/data.ts` against `delivery-static`, the admin
 * bootstrap routes, the collections' and blocks' field layouts, the block schema against its lock file, the `zoneField` options of the collections, the date range schemas against the served collection UI, the public status filters, the pages read with values of the default language, the media paths, and the fix for an uncut field grant.
 */
export function layerHostProblems(input: LayerHostCheckInput): HostProblem[] {
  const problems: HostProblem[] = input.presetProblems.map((problem) =>
    error(problem.code, problem.message, {
      ...(problem.pipeline === undefined ? {} : { pipeline: problem.pipeline }),
      ...(problem.hint === undefined ? {} : { hint: problem.hint }),
    }),
  )
  for (const warning of input.presetWarnings ?? []) {
    problems.push({
      code: warning.code,
      severity: 'warning',
      owner: OWNER,
      reason: warning.message,
      ...(warning.hint === undefined ? {} : { hint: warning.hint }),
      ...(warning.pipeline === undefined ? {} : { pipeline: warning.pipeline }),
    })
  }

  if (input.contentTypes !== undefined) {
    const reported = new Set(
      input.presetProblems
        .filter((problem) => problem.code === 'preset/live-write-not-judged')
        .map((problem) => problem.pipeline),
    )
    for (const { code, pipeline, message, hint } of unjudgedPipelineWarnings(input.pipelines, {
      collections: input.contentTypes,
      collectionsUi: input.collectionsUi,
      modules: input.configModules,
    })) {
      if (!reported.has(pipeline))
        problems.push({ code, severity: 'warning', owner: OWNER, pipeline, reason: message, hint })
    }
  }

  for (const layout of input.layoutProblems ?? []) problems.push(error('collection-layout', layout))
  for (const layout of input.blockLayoutProblems ?? []) problems.push(error('block-layout', layout))

  for (const lock of input.blockLockProblems ?? []) problems.push(error('block-lock', lock))
  for (const lock of input.blockLockWarnings ?? [])
    problems.push({ code: 'block-lock', severity: 'warning', owner: OWNER, reason: lock })

  const { contentTypes, fieldTypes } = input
  if (contentTypes !== undefined && fieldTypes !== undefined) {
    problems.push(
      ...guarded('zone-field', () =>
        collectionZoneFieldProblems(contentTypes, fieldTypes, input.collectionsUi).map((problem) =>
          error(problem.code, problem.message),
        ),
      ),
    )
    problems.push(
      ...guarded('date-range-schema', () => {
        const failure = dateRangeSchemaFailure(input.configModules, () => contentTypes, fieldTypes, input.collectionsUi)
        return failure === undefined ? [] : [error('date-range-schema', failure)]
      }),
    )
  }

  if (input.siteModel !== undefined) {
    const site = siteModelProblem(input.configModules, input.siteModel)
    if (site !== undefined)
      problems.push(error('site-model', site, { module: '@michaelthielemann/kestrel-site-default' }))
  }

  if (input.siteData !== undefined) {
    const { failure, warning } = siteDataProblem(input.configModules, input.siteData)
    if (failure !== undefined) problems.push(error('site-data', failure))
    if (warning !== undefined)
      problems.push({
        code: 'site-data',
        severity: 'warning',
        owner: OWNER,
        reason: warning.message,
        hint: warning.hint,
      })
  }

  const manifest = input.manifest
  if (manifest !== undefined) {
    const admin = adminBootstrapProblem(manifest.triggers.http)
    if (admin !== undefined) problems.push(error('admin-bootstrap', admin))

    const owner = (step: string): string | undefined => manifest.steps.find((entry) => entry.name === step)?.module
    problems.push(
      ...guarded('status-filter', () => {
        const httpPipelines = manifest.triggers.http.map((trigger) => trigger.pipeline)
        const { failure, warning } = projectStatusFilter(
          input.modules,
          input.configModules,
          owner('content.list'),
          input.collectionsUi,
          input.pipelines,
          httpPipelines,
        )
        const links = projectLinkCheckFailure(
          input.modules,
          input.configModules,
          owner('content.list'),
          input.collectionsUi,
          input.pipelines,
        )
        return [
          ...(failure === undefined ? [] : [error('status-filter', failure)]),
          ...(warning === undefined
            ? []
            : [{ code: 'status-filter', severity: 'warning' as const, owner: OWNER, reason: warning }]),
          ...(links === undefined ? [] : [error('link-check', links)]),
        ]
      }),
    )
    if (contentTypes !== undefined) {
      const reported = new Set(
        input.presetProblems.filter(({ code }) => code === 'preset/page-fallback').map(({ pipeline }) => pipeline),
      )
      for (const { code, pipeline, message, hint } of bootedPageFallbackProblems(
        input.pipelines,
        manifest.triggers.http.map((trigger) => trigger.pipeline),
        contentTypes,
      )) {
        if (!reported.has(pipeline)) problems.push(error(code, message, { pipeline, hint }))
      }
    }
    if (input.complete) {
      problems.push(
        ...guarded('media-paths', () =>
          projectMediaPathProblems(manifest, owner, input.modules, input.configModules).map((reason) =>
            error('media-paths', reason),
          ),
        ),
      )
    }
  }

  for (const bootError of input.bootErrors) {
    const hint = fieldGrantHint(bootError.owner, bootError.reason)
    if (hint !== undefined)
      problems.push({
        code: 'field-grant-hint',
        severity: 'warning',
        owner: OWNER,
        module: bootError.owner,
        reason: hint,
      })
    const entryHint = pipelineEntryHint(bootError.owner, bootError.code)
    if (entryHint !== undefined)
      problems.push({
        code: 'pipeline-entry-hint',
        severity: 'warning',
        owner: OWNER,
        module: bootError.owner,
        reason: entryHint,
      })
  }
  return problems
}
