import { defineAction, type ActionContext, type ActionStep } from '#kestrel-core/app/utils/actions'
import type { ApiErrorDetails, ReferenceTo } from '#kestrel-admin/types/api'
import type { AdminTransition, Workflow } from '#kestrel-admin/types/kestrel'
import type { DeleteConsent } from '../utils/delete-consent'
import { routeFrom } from '../utils/capabilities'
import { referrersOf } from '../utils/references'
import { deleteLead, isReferenced, previewDeleteAction, deleteOutcome } from './shared'
import { apiEach } from './steps/api'
import { dialogConfirm, guardAnySucceeded, guardSelection } from './steps/guard'
import {
  isAccountRefusal,
  itemReason,
  opsBusy,
  toastFailure,
  toastFailureText,
  toastPartialFailure,
  toastSuccess,
  type ItemNames,
} from './steps/notify'
import {
  compactText,
  fixOf,
  joinTexts,
  messageOf,
  partsOf,
  stackTexts,
  technicalOf,
  type DisplayText,
  type TechnicalPart,
} from '../utils/display-text'
import { listRefresh } from './steps/route'
import { errorIdPart, isAnsweredRefusal, type FailureTrace, outcomeWords } from '../utils/api-failure'
import { isStaleConflict, isVersionUnknown, versionUnknown, withExpectedUpdatedAt } from '../utils/save-conflict'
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
  /** The workflow step that takes the entries live or back to draft; without it the status field is written. */
  transition?: AdminTransition
  /** The step's name in the admin language, which the messages use instead of "published" and "taken back". */
  action?: string
  /** The comment every entry's history records with the step. */
  comment?: string
  /** Publishing runs only once confirmed; whether taking entries back asks first is the caller's to decide. */
  confirmed: boolean
  locale?: string
  /** The name each record is shown under in a failure message; a record without one reads as a nameless failure. */
  names?: ItemNames
  /**
   * The `updatedAt` each record was listed with, sent as `expectedUpdatedAt` so a record saved elsewhere since is not
   * overwritten; a record without one is not sent and fails as `versionUnknown`.
   */
  updatedAtOf: (id: string) => number | null
  /** The confirming dialog lists the failed entries with their reasons; only the number that went through is toasted. */
  inline?: boolean
  /** Opens a record; the toast that names the one entry saved elsewhere meanwhile offers it. */
  open?: (id: string) => void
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
  /**
   * The `updatedAt` each entry was shown with, sent as `expectedUpdatedAt` so an entry saved elsewhere since stays;
   * one that is null is not sent and fails as `versionUnknown`, one that is undefined is sent without.
   */
  updatedAtOf?: (id: string) => number | null | undefined
  /** The confirming dialog reports how each entry went, and the caller tells a run that went through. */
  inline?: boolean
  ops: BusyPort
  refresh: RefreshPort
  /** What the delete of a record agrees to break. */
  consentOf?: ((id: string) => DeleteConsent | undefined) | undefined
  /** Called with the id of a record the server refused to delete, the records that refer to it and what the server said about it, instead of an error toast. */
  onConflict?: (id: string, refs: ReferenceTo[], details: ApiErrorDetails | undefined) => void
}

const NAMES_SHOWN = 3

function namesOf(t: Translate, items: readonly EachItemResult<unknown>[], names: ItemNames | undefined): string {
  const quoted = items
    .slice(0, NAMES_SHOWN)
    .map((item) => t('list.outcomeName', { name: names?.(item.id) ?? t('common.untitled') }))
    .join(', ')
  return items.length > NAMES_SHOWN ? t('list.outcomeMore', { names: quoted, n: items.length - NAMES_SHOWN }) : quoted
}

function singleOutcome(t: Translate, id: string, input: BulkStatusInput): string {
  const name = input.names?.(id) ?? t('common.untitled')
  if (input.action !== undefined) return t('list.stepOutcomeSingle', { name, action: input.action })
  return t(input.live ? 'list.publishOutcomeSingle' : 'list.unpublishOutcomeSingle', { name })
}

function statusOutcomeText(t: Translate, report: EachReport<unknown>, input: BulkStatusInput): DisplayText {
  const counts = { done: report.succeeded, failed: report.failed }
  const head =
    input.action === undefined
      ? t(input.live ? 'list.publishOutcome' : 'list.unpublishOutcome', counts)
      : t('list.stepOutcome', { ...counts, action: input.action })
  const groups = new Map<string, { cause: string; fix: string | undefined; items: EachItemResult<unknown>[] }>()
  const server = new Map<string, TechnicalPart>()
  const reasonsSaid: DisplayText[] = []
  for (const item of report.results) {
    if (item.ok) continue
    const said = itemReason(t, item)
    reasonsSaid.push(said)
    const cause = messageOf(said)
    const fix = fixOf(said)
    for (const part of technicalOf(said)) if (part.server) server.set(part.text, part)
    const key = JSON.stringify([cause, fix])
    const group = groups.get(key) ?? { cause, fix, items: [] }
    group.items.push(item)
    groups.set(key, group)
  }
  const single = report.results.length === 1 ? report.results[0] : undefined
  const texts = [...groups.values()].map(({ cause, fix, items }, i) => {
    const named = () => t('list.outcomeGroup', { names: namesOf(t, items, input.names), reason: cause })
    const message = single
      ? `${singleOutcome(t, single.id, input)} ${cause}`
      : i === 0
        ? t('list.statusOutcome', { head, reasons: named() })
        : named()
    return fix === undefined ? message : { message, fix }
  })
  const together = joinTexts(reasonsSaid)
  const unworded = typeof together === 'string' ? undefined : together.unworded
  const { technical: _technical, ...parts } = partsOf(stackTexts(texts))
  return compactText({
    ...parts,
    ...(server.size ? { technical: [...server.values()] } : {}),
    ...(unworded ? { unworded } : {}),
  })
}

const OPEN_TOAST_MS = 10_000

function unreachedOutcome(t: Translate, text: DisplayText, trace: FailureTrace): DisplayText {
  const id = errorIdPart(t, trace)
  return id ? { ...partsOf(text), technical: [...technicalOf(text), id] } : text
}

function toastStatusOutcome() {
  return defineUiStep<BulkStatusInput, EachReport<unknown>>('toast.statusOutcome', (ctx) => {
    const report = eachReport(ctx, 'toast.statusOutcome')
    if (report.failed === 0 || ctx.input.inline) return
    const { deps } = ctx.input
    const text = statusOutcomeText(deps.t, report, ctx.input)
    const failed = report.results.filter((item) => !item.ok)
    const stale = failed.filter((item) => isStaleConflict(item))
    const { open } = ctx.input
    if (
      stale.length === 1 &&
      stale[0] &&
      open &&
      deps.toast.warningWithAction &&
      failed.every((item) => isAnsweredRefusal(item))
    ) {
      const { id } = stale[0]
      deps.toast.warningWithAction(text, { label: deps.t('list.openEntry'), run: () => open(id) }, OPEN_TOAST_MS)
      return
    }
    const explained = failed.filter((item) => !isAccountRefusal(item))
    if (report.succeeded === 0 && explained.length === 0) return
    const trace =
      explained.find((item) => !isAnsweredRefusal(item) && !isVersionUnknown(item)) ??
      explained.find((item) => isAnsweredRefusal(item))
    if (trace?.reached === false) toastFailureText(deps, unreachedOutcome(deps.t, text, trace), trace)
    else if (trace) toastFailure(deps, text, trace)
    else (deps.toast.warning ?? deps.toast.error)(text)
  })
}

function toastStatusDone() {
  return defineUiStep<BulkStatusInput, EachReport<unknown>>('toast.summary', (ctx) => {
    const report = eachReport(ctx, 'toast.summary')
    if (report.succeeded === 0 || report.failed > 0 || ctx.input.inline) return
    const { t, toast } = ctx.input.deps
    const { action, live } = ctx.input
    toast.success(
      action === undefined
        ? t(live ? 'list.publishDone' : 'list.unpublishDone', { n: report.succeeded })
        : t('list.stepDone', { action, n: report.succeeded }),
    )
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
      refuse: (ctx, id) => (ctx.input.updatedAtOf(id) === null ? versionUnknown : null),
      call: (ctx, id) => {
        const { transition, locale, comment } = ctx.input
        const expected = ctx.input.updatedAtOf(id)
        const outcome = outcomeWords(ctx.input.deps.t, 'listStatus')
        if (transition?.run)
          return {
            route: routeFrom(transition.run, { id }),
            outcome,
            query: { ...(locale ? { locale } : {}), ...(expected === null ? {} : { expectedUpdatedAt: expected }) },
            ...(comment ? { body: { comment } } : {}),
          }
        const query = withExpectedUpdatedAt(undefined, expected)
        const call = {
          route: ctx.input.deps.capabilities.verbRoute(ctx.input.collection, 'update', { id }),
          outcome,
          body: statusBody(ctx.input),
        }
        return query === undefined ? call : { ...call, query }
      },
      policy: 'continue',
      onDone: (ctx, report) => {
        ctx.result = report
      },
    }),
    toastStatusOutcome(),
    toastStatusDone(),
    listRefresh<BulkStatusInput, EachReport<unknown>>(),
  ],
  always: [opsBusy<BulkStatusInput, EachReport<unknown>>(false)],
})

const unlessInline = (
  step: ActionStep<BulkDeleteInput, EachReport<unknown>>,
): ActionStep<BulkDeleteInput, EachReport<unknown>> => ({
  ...step,
  run: (ctx) => (ctx.input.inline === true ? undefined : step.run(ctx)),
})

export const previewBulkDelete = previewDeleteAction('previewBulkDelete')

export const bulkDelete = defineAction<BulkDeleteInput, EachReport<unknown>>({
  name: 'bulkDelete',
  steps: [
    dialogConfirm<BulkDeleteInput, EachReport<unknown>>((ctx) => ctx.input.confirmed),
    opsBusy<BulkDeleteInput, EachReport<unknown>>(true),
    apiEach<BulkDeleteInput, EachReport<unknown>>('api.each', {
      items: (ctx) => ctx.input.ids,
      refuse: (ctx, id) => (ctx.input.updatedAtOf?.(id) === null ? versionUnknown : null),
      call: (ctx, id) => {
        const query = withExpectedUpdatedAt({ ...ctx.input.consentOf?.(id) }, ctx.input.updatedAtOf?.(id) ?? null) ?? {}
        const route = ctx.input.deps.capabilities.verbRoute(ctx.input.collection, 'delete', { id })
        const outcome = deleteOutcome(ctx.input.deps.t, ctx.input.names, id)
        return Object.keys(query).length === 0 ? { route, outcome } : { route, outcome, query }
      },
      policy: 'continue',
      defer: (ctx, item, pending) => {
        if (item.code !== 'CONFLICT') return false
        const referrers = referrersOf(item.details)
        return (
          referrers.length > 0 &&
          referrers.every((r) => r.type === ctx.input.collection && ctx.input.ids.includes(r.id)) &&
          referrers.some((r) => pending.includes(r.id))
        )
      },
      onItemError: (ctx, item) => {
        if (isReferenced(item)) ctx.input.onConflict?.(item.id, referrersOf(item.details), item.details)
      },
      onDone: (ctx, report) => {
        ctx.result = report
      },
    }),
    unlessInline(guardAnySucceeded<BulkDeleteInput>(deleteLead)),
    unlessInline(toastPartialFailure<BulkDeleteInput>(deleteLead, isReferenced)),
    listRefresh<BulkDeleteInput, EachReport<unknown>>(),
    unlessInline(
      toastSuccess<BulkDeleteInput, EachReport<unknown>>((ctx) =>
        ctx.result !== undefined && ctx.result.failed > 0
          ? null
          : {
              key: ctx.input.deps.capabilities.hasVerb(ctx.input.collection, 'trash')
                ? 'toast.movedToTrash'
                : 'toast.deleted',
            },
      ),
    ),
  ],
  always: [opsBusy<BulkDeleteInput, EachReport<unknown>>(false)],
})
