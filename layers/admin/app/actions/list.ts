import { defineAction, type ActionContext } from '#kestrel-core/app/utils/actions'
import type { ReferenceTo } from '#kestrel-admin/types/api'
import type { Workflow } from '#kestrel-admin/types/kestrel'
import { referrersOf } from '../utils/references'
import { deleteLead, isReferenced, previewDeleteAction } from './shared'
import { apiEach } from './steps/api'
import { dialogConfirm, guardAnySucceeded, guardSelection } from './steps/guard'
import { itemReason, opsBusy, toastFailure, toastPartialFailure, toastSummary, toastSuccess, type ItemNames } from './steps/notify'
import { listRefresh } from './steps/route'
import { isAnsweredRefusal } from '../utils/api-failure'
import { defineUiStep } from './define'
import type { BusyPort, EachItemResult, EachReport, RefreshPort, Translate, WithDeps } from './types'

function eachReport<I, T>(ctx: ActionContext<I, EachReport<T>>, step: string): EachReport<T> {
  if (ctx.result === undefined) throw new Error(`api.each must run before ${step}`)
  return ctx.result
}

export interface BulkStatusInput extends WithDeps {
  collection: string
  ids: readonly string[]
  workflow: Workflow
  live: boolean
  /** Publishing runs only once the person confirmed it; taking entries back needs no confirmation. */
  confirmed: boolean
  locale?: string
  /** The name each record is shown under in a failure message; a record without one reads as a nameless failure. */
  names?: ItemNames
  /** The confirming dialog lists the reasons beside its entries when none went through, and nothing is toasted then. */
  inline?: boolean
  ops: BusyPort
  refresh: RefreshPort
}

const statusBody = (input: BulkStatusInput): Record<string, unknown> => ({
  [input.workflow.field]: input.live ? input.workflow.live : input.workflow.draft,
  ...(input.locale ? { locale: input.locale } : {}),
})

export interface BulkDeleteInput extends WithDeps {
  collection: string
  ids: readonly string[]
  confirmed: boolean
  /** The name each record is shown under in a failure message; a record without one reads as a nameless failure. */
  names?: ItemNames
  ops: BusyPort
  refresh: RefreshPort
  /** Called with the id of a record the server refused to delete, and the records that refer to it, instead of an error toast. */
  onConflict?: (id: string, refs: ReferenceTo[]) => void
}

const NAMES_SHOWN = 3

function namesOf(t: Translate, items: readonly EachItemResult<unknown>[], names: ItemNames | undefined): string {
  const quoted = items.slice(0, NAMES_SHOWN).map((item) => t('list.outcomeName', { name: names?.(item.id) ?? t('common.untitled') })).join(', ')
  return items.length > NAMES_SHOWN ? t('list.outcomeMore', { names: quoted, n: items.length - NAMES_SHOWN }) : quoted
}

function statusOutcomeText(t: Translate, report: EachReport<unknown>, input: BulkStatusInput): string {
  const head = t(input.live ? 'list.publishOutcome' : 'list.unpublishOutcome', { done: report.succeeded, failed: report.failed })
  const groups = new Map<string, EachItemResult<unknown>[]>()
  for (const item of report.results) {
    if (item.ok) continue
    const reason = itemReason(t, item)
    groups.set(reason, [...(groups.get(reason) ?? []), item])
  }
  const reasons = [...groups].map(([reason, items]) => t('list.outcomeGroup', { names: namesOf(t, items, input.names), reason })).join(' ')
  return t('list.statusOutcome', { head, reasons })
}

function toastStatusOutcome() {
  return defineUiStep<BulkStatusInput, EachReport<unknown>>('toast.statusOutcome', (ctx) => {
    const report = eachReport(ctx, 'toast.statusOutcome')
    if (report.failed === 0) return
    if (ctx.input.inline && report.succeeded === 0) return
    const { deps } = ctx.input
    const failed = report.results.filter((item) => !item.ok)
    const trace = failed.find((item) => !isAnsweredRefusal(item)) ?? failed[0]
    if (trace) toastFailure(deps, statusOutcomeText(deps.t, report, ctx.input), trace)
  })
}

export const bulkSetStatus = defineAction<BulkStatusInput, EachReport<unknown>>({
  name: 'bulkSetStatus',
  steps: [
    guardSelection<BulkStatusInput, EachReport<unknown>>((ctx) => ctx.input.ids),
    dialogConfirm<BulkStatusInput, EachReport<unknown>>((ctx) => !ctx.input.live || ctx.input.confirmed),
    opsBusy<BulkStatusInput, EachReport<unknown>>(true),
    apiEach<BulkStatusInput, EachReport<unknown>>('api.each', {
      items: (ctx) => ctx.input.ids,
      call: (ctx, id) => ({
        route: ctx.input.deps.capabilities.verbRoute(ctx.input.collection, 'update', { id }),
        body: statusBody(ctx.input),
      }),
      policy: 'continue',
      onDone: (ctx, report) => {
        ctx.result = report
      },
    }),
    toastStatusOutcome(),
    toastSummary<BulkStatusInput, EachReport<unknown>>((ctx) => ({
      report: eachReport(ctx, 'toastSummary'),
      successKey: ctx.input.live ? 'list.publishDone' : 'list.unpublishDone',
      params: { n: ctx.input.ids.length },
    })),
    listRefresh<BulkStatusInput, EachReport<unknown>>(),
  ],
  always: [opsBusy<BulkStatusInput, EachReport<unknown>>(false)],
})

export const previewBulkDelete = previewDeleteAction('previewBulkDelete')

export const bulkDelete = defineAction<BulkDeleteInput, EachReport<unknown>>({
  name: 'bulkDelete',
  steps: [
    dialogConfirm<BulkDeleteInput, EachReport<unknown>>((ctx) => ctx.input.confirmed),
    opsBusy<BulkDeleteInput, EachReport<unknown>>(true),
    apiEach<BulkDeleteInput, EachReport<unknown>>('api.each', {
      items: (ctx) => ctx.input.ids,
      call: (ctx, id) => ({ route: ctx.input.deps.capabilities.verbRoute(ctx.input.collection, 'delete', { id }) }),
      policy: 'continue',
      onItemError: (ctx, item) => {
        if (item.code === 'CONFLICT') {
          const refs = referrersOf(item.details)
          if (refs.length > 0) ctx.input.onConflict?.(item.id, refs)
        }
      },
      onDone: (ctx, report) => {
        ctx.result = report
      },
    }),
    guardAnySucceeded<BulkDeleteInput>(deleteLead),
    toastPartialFailure<BulkDeleteInput>(deleteLead, isReferenced),
    listRefresh<BulkDeleteInput, EachReport<unknown>>(),
    toastSuccess<BulkDeleteInput, EachReport<unknown>>((ctx) => (ctx.result !== undefined && ctx.result.failed > 0 ? null : { key: 'toast.deleted' })),
  ],
  always: [opsBusy<BulkDeleteInput, EachReport<unknown>>(false)],
})
