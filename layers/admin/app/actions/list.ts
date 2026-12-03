import { defineAction, type ActionContext } from '#kestrel-core/app/utils/actions'
import type { ReferenceTo } from '#kestrel-admin/types/api'
import type { Workflow } from '#kestrel-admin/types/kestrel'
import { referencedBy } from '../utils/references'
import { previewDeleteAction } from './shared'
import { apiEach } from './steps/api'
import { dialogConfirm, guardAnySucceeded, guardSelection } from './steps/guard'
import { lastFailureText, opsBusy, opsError, toastItemFailure, toastPartialFailure, toastSummary, toastSuccess, type ItemNames } from './steps/notify'
import { listRefresh } from './steps/route'
import type { BusyPort, EachReport, RefreshPort, WithDeps } from './types'

function eachReport<I, T>(ctx: ActionContext<I, EachReport<T>>, step: string): EachReport<T> {
  if (ctx.result === undefined) throw new Error(`api.each must run before ${step}`)
  return ctx.result
}

export interface BulkStatusInput extends WithDeps {
  collection: string
  ids: readonly string[]
  workflow: Workflow
  live: boolean
  locale?: string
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

export const bulkSetStatus = defineAction<BulkStatusInput, EachReport<unknown>>({
  name: 'bulkSetStatus',
  steps: [
    guardSelection<BulkStatusInput, EachReport<unknown>>((ctx) => ctx.input.ids),
    opsBusy<BulkStatusInput, EachReport<unknown>>(true),
    apiEach<BulkStatusInput, EachReport<unknown>>('api.each', {
      items: (ctx) => ctx.input.ids,
      call: (ctx, id) => ({
        route: ctx.input.deps.capabilities.verbRoute(ctx.input.collection, 'update', { id }),
        body: statusBody(ctx.input),
      }),
      policy: 'continue',
      onItemError: (ctx, item) => {
        toastItemFailure(ctx.input.deps, item, 'list.statusFailed')
      },
      onDone: (ctx, report) => {
        ctx.result = report
      },
    }),
    opsError<BulkStatusInput, EachReport<unknown>>((ctx) => (ctx.result && ctx.result.failed > 0 ? lastFailureText(ctx.input.deps.t, ctx.result, 'list.statusFailed') : null)),
    toastSummary<BulkStatusInput, EachReport<unknown>>((ctx) => ({
      report: eachReport(ctx, 'toastSummary'),
      successKey: ctx.input.live ? 'toast.published' : 'toast.unpublished',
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
          const refs = referencedBy(item.details, item.message ?? '')
          if (refs.length > 0) {
            ctx.input.onConflict?.(item.id, refs)
            return
          }
        }
      },
      onDone: (ctx, report) => {
        ctx.result = report
      },
    }),
    guardAnySucceeded<BulkDeleteInput>('editor.deleteFailed', (input) => input.names),
    toastPartialFailure<BulkDeleteInput>('editor.deleteFailed', (input) => input.names, (item) => item.code === 'CONFLICT' && referencedBy(item.details, item.message ?? '').length > 0),
    listRefresh<BulkDeleteInput, EachReport<unknown>>(),
    toastSuccess<BulkDeleteInput, EachReport<unknown>>(() => ({ key: 'toast.deleted' })),
  ],
  always: [opsBusy<BulkDeleteInput, EachReport<unknown>>(false)],
})
