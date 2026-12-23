import { defineAction, type ActionDefinition, type ActionStep } from '#kestrel-core/app/utils/actions'
import { defineUiStep } from './define'
import type { LiveProbe } from '../utils/live-probe'
import type { Capability } from '#kestrel-admin/types/kestrel'
import { buildDeleteReport, type BatchDeleteReport } from '../utils/collection-ops'
import { referencesPrecheck } from './steps/api'
import { guardSelection } from './steps/guard'
import { referrersOf } from '../utils/references'
import { namedLead, type ItemNames } from './steps/notify'
import type { EachItemResult, WithDeps } from './types'

export interface PreviewDeleteInput extends WithDeps {
  collection: string
  ids: readonly string[]
  capability: Capability | undefined
  many?: Capability | undefined
  /** The language the editor could remove on its own; the answer then says whether the server would refuse that. */
  translationLocale?: string | undefined
  /** How to read which entries are public, for a collection with a publishing step. */
  live?: LiveProbe | undefined
}

const PARALLEL_READS = 6

async function visibility(input: PreviewDeleteInput, live: LiveProbe, id: string): Promise<'public' | 'hidden' | 'unknown'> {
  const { api, capabilities } = input.deps
  for (const locale of live.locales) {
    try {
      const entry = await api<Record<string, unknown>>(capabilities.verbRoute(input.collection, 'readAny', { id }), locale === undefined ? {} : { query: { locale } })
      if (entry[live.field] === live.state) return 'public'
    } catch {
      return 'unknown'
    }
  }
  return 'hidden'
}

function countOffline(): ActionStep<PreviewDeleteInput, BatchDeleteReport> {
  return defineUiStep<PreviewDeleteInput, BatchDeleteReport>('delete.offline', async (ctx) => {
    const { live, deps, collection, ids } = ctx.input
    const report = ctx.result
    if (live === undefined || report === undefined || report.sessionExpired === true || !deps.capabilities.hasVerb(collection, 'readAny')) return
    const staying = new Set(report.blocked.map((entry) => entry.id))
    const going = ids.filter((id) => !staying.has(id))
    const found: string[] = []
    for (let from = 0; from < going.length; from += PARALLEL_READS) {
      found.push(...await Promise.all(going.slice(from, from + PARALLEL_READS).map((id) => visibility(ctx.input, live, id))))
    }
    ctx.result = { ...report, offline: found.filter((answer) => answer === 'public').length, unknownState: found.filter((answer) => answer === 'unknown').length }
  })
}

export function previewDeleteAction(name: string): ActionDefinition<PreviewDeleteInput, BatchDeleteReport> {
  return defineAction<PreviewDeleteInput, BatchDeleteReport>({
    name,
    steps: [
      guardSelection<PreviewDeleteInput, BatchDeleteReport>((ctx) => ctx.input.ids),
      referencesPrecheck<PreviewDeleteInput, BatchDeleteReport>('references.precheck', {
        capability: (ctx) => ctx.input.capability,
        many: (ctx) => ctx.input.many,
        ids: (ctx) => ctx.input.ids,
        translationLocale: (ctx) => ctx.input.translationLocale,
        onError: 'stop',
        onDone: (ctx, report) => {
          const built = buildDeleteReport([...ctx.input.ids], report.byId, report.checked, ctx.input.collection, report.verifiable, report.refusals)
          const known = report.translation === undefined ? built : { ...built, translation: report.translation }
          ctx.result = report.sessionExpired === true ? { ...known, sessionExpired: true } : known
        },
      }),
      countOffline(),
    ],
  })
}

/** The lead of a failed delete, which names the record by its title. */
export const deleteLead = (input: { names?: ItemNames }) => namedLead('editor.deleteFailed', 'editor.deleteFailedUnnamed', input.names)

/** Whether the server refused to delete the record because other records refer to it; the refused view reports that. */
export const isReferenced = (item: EachItemResult<unknown>): boolean => item.code === 'CONFLICT' && referrersOf(item.details).length > 0
