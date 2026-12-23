import { defineAction, type ActionDefinition, type ActionStep } from '#kestrel-core/app/utils/actions'
import { defineUiStep } from './define'
import type { LiveProbe } from '../utils/live-probe'
import type { Capability } from '#kestrel-admin/types/kestrel'
import type { PageTreeNode } from '#kestrel-admin/types/api'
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
  /** The languages of the content, which a routed collection without a publishing step serves. */
  locales?: readonly string[] | undefined
  /** The language the view shows. */
  shown?: string | undefined
  /** Whether the view already shows the entry as public in that language, so it is not read. */
  knownPublic?: ((id: string) => boolean) | undefined
}

const PARALLEL_READS = 6

type Visibility = { here: boolean, locales: readonly string[] } | 'unknown' | null

function publicIn(locales: readonly string[], shown: string | undefined): Visibility {
  if (locales.length === 0) return null
  return { here: shown === undefined || locales.includes(shown), locales }
}

async function readState(input: PreviewDeleteInput, live: LiveProbe, id: string): Promise<Visibility> {
  const { api, capabilities } = input.deps
  const known = input.knownPublic?.(id) === true
  const found: string[] = []
  let here = false
  for (const locale of live.locales) {
    const shown = locale === undefined || input.shown === undefined || locale === input.shown
    let entry: Record<string, unknown> | undefined
    if (!(known && shown)) {
      try {
        entry = await api<Record<string, unknown>>(capabilities.verbRoute(input.collection, 'readAny', { id }), locale === undefined ? {} : { query: { locale } })
      } catch {
        return here || found.length > 0 || known ? { here: here || known, locales: found } : 'unknown'
      }
      if (entry[live.field] !== live.state) continue
    }
    here ||= shown
    if (locale !== undefined) found.push(locale)
    if (input.shown === undefined) break
  }
  return here || found.length > 0 ? { here, locales: found } : null
}

async function inBatches<T>(ids: readonly string[], read: (id: string) => Promise<T>): Promise<T[]> {
  const found: T[] = []
  for (let from = 0; from < ids.length; from += PARALLEL_READS) found.push(...await Promise.all(ids.slice(from, from + PARALLEL_READS).map(read)))
  return found
}

async function routedVisibility(input: PreviewDeleteInput, ids: readonly string[]): Promise<Visibility[] | null> {
  const { api, capabilities } = input.deps
  if (!capabilities.hasVerb(input.collection, 'previewPath')) return null
  if (!capabilities.hasVerb(input.collection, 'tree')) return ids.map(() => ({ here: true, locales: [] }))
  const nodes = await api<PageTreeNode[]>(capabilities.verbRoute(input.collection, 'tree')).catch(() => null)
  return ids.map((id) => {
    const node = nodes?.find((candidate) => candidate.id === id)
    if (node === undefined) return 'unknown'
    const locales = input.locales ?? Object.keys(node.paths)
    return publicIn(locales.filter((locale) => node.live[locale] === true && typeof node.paths[locale] === 'string'), input.shown)
  })
}

async function visibilities(input: PreviewDeleteInput, ids: readonly string[]): Promise<Visibility[] | null> {
  const { live } = input
  if (live === undefined) return input.locales === undefined ? null : routedVisibility(input, ids)
  return input.deps.capabilities.hasVerb(input.collection, 'readAny') ? inBatches(ids, (id) => readState(input, live, id)) : null
}

function countOffline(): ActionStep<PreviewDeleteInput, BatchDeleteReport> {
  return defineUiStep<PreviewDeleteInput, BatchDeleteReport>('delete.offline', async (ctx) => {
    const report = ctx.result
    if (report === undefined || report.sessionExpired === true) return
    const staying = new Set(report.blocked.map((entry) => entry.id))
    const found = await visibilities(ctx.input, ctx.input.ids.filter((id) => !staying.has(id)))
    if (found === null) return
    const counted = found.filter((answer) => answer !== 'unknown' && answer !== null)
    const locales = [...new Set(counted.flatMap((answer) => answer.locales))]
    const order = ctx.input.live?.locales ?? ctx.input.locales ?? []
    ctx.result = {
      ...report,
      offline: counted.length,
      offlineLocales: locales.some((locale) => locale !== ctx.input.shown) && ctx.input.shown !== undefined ? locales.sort((x, y) => order.indexOf(x) - order.indexOf(y)) : [],
      shownLive: counted.some((answer) => answer.here),
      unknownState: found.filter((answer) => answer === 'unknown').length,
    }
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
