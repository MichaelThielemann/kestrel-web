import { defineAction, type ActionDefinition, type ActionStep } from '#kestrel-core/app/utils/actions'
import type { OutcomeWords } from '../utils/api-failure'
import { defineUiStep } from './define'
import type { CopyProbe } from '../utils/copy-probe'
import type { LiveProbe } from '../utils/live-probe'
import type { Capability } from '#kestrel-admin/types/kestrel'
import type { ListPage, PageTreeNode } from '#kestrel-admin/types/api'
import { boundaryCast } from '#kestrel/cast'
import { inBlocks } from '../utils/in-blocks'
import { readField } from '../utils/entry-field'
import { readListEntries } from '../utils/list-reader'
import { buildDeleteReport, type BatchDeleteReport } from '../utils/collection-ops'
import { referencesPrecheck } from './steps/api'
import { guardSelection } from './steps/guard'
import { asksConsent } from '../utils/delete-consent'
import { referrersOf } from '../utils/references'
import { itemLead, namedLead, type ItemNames } from './steps/notify'
import type { EachItemResult, Translate, WithDeps } from './types'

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
  /** The state the view already shows of an entry in that language, so that it is not read; `undefined` where it shows none. */
  shownState?: ((id: string) => string | undefined) | undefined
  /** How many entries the collection has, where the view knows it. */
  entries?: number | undefined
  /** Which working copies to count, for a view that says what happens to them. */
  copies?: CopyProbe | undefined
}

type Visibility = { here: boolean; locales: readonly string[] } | 'unknown' | null

function publicIn(locales: readonly string[], shown: string | undefined): Visibility {
  if (locales.length === 0) return null
  return { here: shown === undefined || locales.includes(shown), locales }
}

async function visibleByState(
  input: PreviewDeleteInput,
  live: LiveProbe,
  ids: readonly string[],
): Promise<Visibility[]> {
  const found = new Map<string, string[]>(ids.map((id) => [id, []]))
  const here = new Set<string>()
  const unread = new Set<string>()
  for (const locale of live.locales) {
    const shown = locale === undefined || input.shown === undefined || locale === input.shown
    const listed = (id: string): string | undefined => {
      const state = shown ? input.shownState?.(id) : undefined
      return input.shown !== undefined || locale === undefined || state === live.state ? state : undefined
    }
    const open = ids.filter(
      (id) => listed(id) === undefined && !unread.has(id) && !(input.shown === undefined && here.has(id)),
    )
    const states = await readField(input.deps, {
      collection: input.collection,
      field: live.field,
      locale,
      ids: open,
      entries: input.entries,
    })
    for (const id of open) if (!states.has(id)) unread.add(id)
    for (const id of ids) {
      if ((listed(id) ?? states.get(id)) !== live.state) continue
      if (shown) here.add(id)
      if (locale !== undefined) found.get(id)?.push(locale)
    }
  }
  return ids.map((id) => {
    const locales = found.get(id) ?? []
    if (here.has(id) || locales.length > 0) return { here: here.has(id), locales }
    return unread.has(id) ? 'unknown' : null
  })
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
    return publicIn(
      locales.filter((locale) => node.live[locale] === true && typeof node.paths[locale] === 'string'),
      input.shown,
    )
  })
}

async function visibilities(input: PreviewDeleteInput, ids: readonly string[]): Promise<Visibility[] | null> {
  const { live } = input
  if (live === undefined) return input.locales === undefined ? null : routedVisibility(input, ids)
  return input.deps.capabilities.hasVerb(input.collection, 'readAny') ? visibleByState(input, live, ids) : null
}

function countOffline(): ActionStep<PreviewDeleteInput, BatchDeleteReport> {
  return defineUiStep<PreviewDeleteInput, BatchDeleteReport>('delete.offline', async (ctx) => {
    const report = ctx.result
    if (report === undefined || report.sessionExpired === true) return
    const staying = new Set(report.blocked.map((entry) => entry.id))
    const found = await visibilities(
      ctx.input,
      ctx.input.ids.filter((id) => !staying.has(id)),
    )
    if (found === null) return
    const counted = found.filter((answer) => answer !== 'unknown' && answer !== null)
    const locales = [...new Set(counted.flatMap((answer) => answer.locales))]
    const order = ctx.input.live?.locales ?? ctx.input.locales ?? []
    ctx.result = {
      ...report,
      offline: counted.length,
      offlineLocales:
        locales.some((locale) => locale !== ctx.input.shown) && ctx.input.shown !== undefined
          ? locales.sort((x, y) => order.indexOf(x) - order.indexOf(y))
          : [],
      shownLive: counted.some((answer) => answer.here),
      unknownState: found.filter((answer) => answer === 'unknown').length,
    }
  })
}

function countCopies(): ActionStep<PreviewDeleteInput, BatchDeleteReport> {
  return defineUiStep<PreviewDeleteInput, BatchDeleteReport>('delete.copies', async (ctx) => {
    const { deps, collection, copies, shown } = ctx.input
    const report = ctx.result
    if (
      copies === undefined ||
      report === undefined ||
      report.sessionExpired === true ||
      !deps.capabilities.hasVerb(collection, 'listWorkingCopies')
    )
      return
    const staying = new Set(report.blocked.map((entry) => entry.id))
    const going = ctx.input.ids.filter((id) => !staying.has(id))
    const read = await Promise.all(
      copies.locales.map(async (locale) => {
        const here = locale === undefined || locale === shown
        const answer = await readListEntries(deps, { collection, verb: 'listWorkingCopies', sort: 'id', locale }).catch(
          () => null,
        )
        const having =
          answer?.rows.map((row) => String(row.id)) ??
          (here ? ctx.input.ids.filter((id) => copies.listed(id) === true) : [])
        return { here, known: answer !== null, having: new Set(having) }
      }),
    )
    const found = going.filter((id) => read.some(({ having }) => having.has(id))).length
    ctx.result = {
      ...report,
      copies: found,
      copiesUnknown: read.every(({ known }) => known) ? 0 : going.length - found,
      shownCopy: ctx.input.ids.some((id) => read.some(({ here, having }) => here && having.has(id))),
    }
  })
}

const trailing = /(?<=.)\/$/

function rulesTo(document: Record<string, unknown>, addresses: ReadonlySet<string>): string[] {
  const rules: unknown[] = Array.isArray(document.rules) ? document.rules : []
  return rules.flatMap((rule) => {
    const { from, to } = boundaryCast<{ from?: unknown; to?: unknown }>(rule ?? {}, 'json')
    return typeof from === 'string' &&
      typeof to === 'string' &&
      addresses.has((to.split(/[?#]/)[0] ?? '').replace(trailing, ''))
      ? [from]
      : []
  })
}

function nameAddresses(): ActionStep<PreviewDeleteInput, BatchDeleteReport> {
  return defineUiStep<PreviewDeleteInput, BatchDeleteReport>('delete.addresses', async (ctx) => {
    const {
      deps: { api, capabilities },
      collection,
      locales,
      shown,
    } = ctx.input
    const report = ctx.result
    if (
      report === undefined ||
      report.sessionExpired === true ||
      report.pause !== undefined ||
      locales === undefined ||
      !capabilities.hasVerb(collection, 'previewPath') ||
      !capabilities.hasVerb(collection, 'listAll')
    )
      return
    const staying = new Set(report.blocked.map((entry) => entry.id))
    const addresses = new Set<string>()
    let home = false
    let unread = false
    for (const ids of inBlocks(ctx.input.ids.filter((id) => !staying.has(id)))) {
      const read = await api<ListPage<Record<string, unknown>>>(capabilities.verbRoute(collection, 'listAll'), {
        query: {
          'id[in]': ids.join(','),
          limit: Math.min(ids.length, capabilities.verbMaxLimit(collection, 'listAll') ?? ids.length),
          ...(shown === undefined ? {} : { locale: shown }),
        },
      }).catch(() => null)
      unread ||= read === null
      for (const { _paths } of read?.items ?? []) {
        for (const [locale, path] of Object.entries(typeof _paths === 'object' && _paths !== null ? _paths : {})) {
          if (typeof path !== 'string') continue
          home ||= path === '/' || path === `/${locale}`
          addresses.add(path.replace(trailing, ''))
        }
      }
    }
    const rules =
      addresses.size > 0 && capabilities.hasVerb('redirects', 'get')
        ? await api<Record<string, unknown>>(capabilities.verbRoute('redirects', 'get')).then(
            (document) => rulesTo(document, addresses),
            () => null,
          )
        : []
    const addressesUnread = unread ? 'pages' : rules === null ? 'redirects' : undefined
    ctx.result = {
      ...report,
      ...(addressesUnread === undefined ? {} : { addressesUnread }),
      ...(home ? { home } : {}),
      ...(rules !== null && rules.length > 0 ? { redirects: rules } : {}),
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
          const built = buildDeleteReport(
            [...ctx.input.ids],
            report.byId,
            report.checked,
            ctx.input.collection,
            report.verifiable,
            report.refusals,
            report.counts,
          )
          const known = report.translation === undefined ? built : { ...built, translation: report.translation }
          const paused = report.pause === undefined ? known : { ...known, pause: report.pause }
          ctx.result = report.sessionExpired === true ? { ...paused, sessionExpired: true } : paused
        },
      }),
      countOffline(),
      countCopies(),
      nameAddresses(),
    ],
  })
}

/** The lead of a failed delete, which names the record by its title. */
export const deleteLead = (input: { names?: ItemNames }) =>
  namedLead('editor.deleteFailed', 'editor.deleteFailedUnnamed', input.names)

/** What to say when the deletion of the record `id` gets no answer. */
export function deleteOutcome(t: Translate, names: ItemNames | undefined, id: string): OutcomeWords {
  const key = names && !names(id) ? 'outcome.unnamedEntryDelete' : 'outcome.entryDelete'
  return {
    message: itemLead(t, namedLead('outcome.entryDelete', 'outcome.unnamedEntryDelete', names), id),
    fix: t(`${key}.fix`),
  }
}

/** Whether the server refused to delete the record because of what other records lose with it; the dialog reports that. */
export const isReferenced = (item: EachItemResult<unknown>): boolean =>
  item.code === 'CONFLICT' && (referrersOf(item.details).length > 0 || asksConsent(item.details))
