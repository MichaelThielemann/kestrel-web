import type {
  Document,
  EventRelayStatus,
  DeleteRefusal,
  ReferenceTo,
  ReferrersAnswer,
  ReferrersManyAnswer,
  TranslationRefusal,
} from '#kestrel-admin/types/api'
import type { Capability } from '#kestrel-admin/types/kestrel'
import type { ActionContext, ActionStep } from '#kestrel-core/app/utils/actions'
import { inBlocks } from '../../utils/in-blocks'
import { routeFrom } from '../../utils/capabilities'
import {
  apiErrorCode,
  apiErrorDetails,
  apiErrorMessage,
  apiErrorReached,
  apiErrorWrite,
  apiErrorRequestId,
  apiErrorRetryable,
  apiErrorRunId,
  apiErrorStatus,
  apiErrorStep,
} from '#kestrel-core/app/utils/api-error'
import { defineUiStep } from '../define'
import { sayCorrections, type CorrectedNames } from './corrected'
import { saveOutcome } from './form'
import type { UiStepName } from '../step-names'
import type {
  ActionDeps,
  ApiCall,
  ApiFailure,
  EachItemResult,
  EachReport,
  EditFormPort,
  PrecheckReport,
  SaveOutcome,
  Translate,
  WithDeps,
} from '../types'
import { isOutcomeUnknown } from '../../utils/api-failure'
import type { DeleteCounts } from '../../utils/delete-consent'
import { NEVER_STORED, versionHidden, withExpectedUpdatedAt } from '../../utils/save-conflict'
import { sentKeys } from '../../utils/edit-form'
import { withConsent, type Consent, type DeletedParts } from '../../utils/undeclared-consent'
import { pauseOf, type ServerPause } from '../../utils/server-pause'
import { correctionsOf, withoutCorrections } from '../../utils/corrections'

type WriteResponse = Document & { _events?: EventRelayStatus }

/** Everything an error message and its mapping read of a failed request. */
export function toApiFailure(e: unknown): ApiFailure {
  return {
    status: apiErrorStatus(e),
    code: apiErrorCode(e),
    retryable: apiErrorRetryable(e),
    message: apiErrorMessage(e),
    runId: apiErrorRunId(e),
    step: apiErrorStep(e),
    details: apiErrorDetails(e),
    requestId: apiErrorRequestId(e),
    reached: apiErrorReached(e),
    ...(apiErrorWrite(e) ? { write: true } : {}),
  }
}

const named = (failure: ApiFailure, call: ApiCall): ApiFailure =>
  call.outcome ? { ...failure, outcome: call.outcome } : failure

/** Sends the form's write once, with the record's `expectedUpdatedAt` (the working copy's when the write goes into one), `NEVER_STORED` for a single document not stored yet, and records the answer or the failure in `out`. A record whose version the account does not see is not sent and fails as `versionHidden`. */
export async function writeForm(deps: ActionDeps, form: EditFormPort, out: SaveOutcome): Promise<void> {
  const single = form.mode === 'single'
  const create = form.id === 'new'
  const copy = !single && !create && form.writesCopy?.() === true
  const route = single
    ? deps.capabilities.verbRoute(form.collection, 'set')
    : create
      ? deps.capabilities.verbRoute(form.collection, 'create')
      : deps.capabilities.verbRoute(form.collection, copy ? 'saveWorkingCopy' : 'update', { id: form.id })
  if (!create && form.versionHidden?.(copy) === true) {
    out.failure = versionHidden
    out.failed = true
    return
  }
  const status = form.workflow()?.field
  const body = form.bodyFor(
    sentKeys({
      whole: single || create,
      copy,
      alone: form.statusAlone?.() === true,
      status,
      fieldKeys: form.fieldKeys(),
      dirtyKeys: form.dirtyKeys(),
    }),
  )
  const rebase = copy ? (form.copyRebase?.() ?? null) : null
  const version = copy || single ? form.expectedUpdatedAt() : (form.pageUpdatedAt?.() ?? form.expectedUpdatedAt())
  const query = create
    ? undefined
    : rebase === null
      ? withExpectedUpdatedAt(undefined, version ?? (single ? NEVER_STORED : null))
      : { ...withExpectedUpdatedAt(undefined, rebase.copyUpdatedAt), rebaseOnto: form.expectedUpdatedAt() }

  const taken = copy || create || single ? null : (form.copyUpdatedAt?.() ?? null)
  const sent = taken === null ? query : { ...query, copyUpdatedAt: taken }
  const guarded = !copy && !create

  try {
    const send = (consent: Consent) =>
      deps.api<WriteResponse>(route, sent === undefined ? { body } : { body, query: { ...sent, ...consent } })
    const { agreed } = out
    const agree =
      form.agreeToDelete &&
      ((parts: DeletedParts, again: boolean) =>
        form.agreeToDelete?.(parts, body, again || agreed !== undefined) ?? Promise.resolve(false))
    const done = await withConsent(
      send,
      guarded ? agree : undefined,
      guarded && agreed !== undefined ? form.agreedNumber?.(agreed, body) : undefined,
    )
    if (done === null) {
      out.declined = true
      out.failure = null
      out.failed = false
      return
    }
    const res = done.answer
    out.record = withoutCorrections(res)
    out.corrected = correctionsOf(res)
    out.sent = body
    out.events = res._events ?? null
    out.failure = null
    out.failed = false
  } catch (e) {
    out.failure = toApiFailure(e)
    out.failed = true
    if (isOutcomeUnknown(out.failure)) form.noteUnanswered?.()
  }
}

/** `writeForm` for a step of a save, which ends as `declined` after a no to the question about stored content it deletes. */
export async function sendForm<I extends WithDeps & { form: EditFormPort }>(
  ctx: ActionContext<I, SaveOutcome>,
  out: SaveOutcome,
): Promise<void> {
  await writeForm(ctx.input.deps, ctx.input.form, out)
  if (out.declined) ctx.fail('guard.removal', { declined: true })
}

export function apiWrite<I extends WithDeps & { form: EditFormPort }>(): ActionStep<I, SaveOutcome> {
  return defineUiStep<I, SaveOutcome>('api.write', async (ctx) => {
    await sendForm(ctx, saveOutcome(ctx, 'api.write'))
  })
}

/** Sends one request; what the server corrected in the values it sent is said in a toast, with the names `corrects` has for them. `false` leaves it to a later step, see `toastSuccess`. */
export function apiRequest<I extends WithDeps, R = unknown, T = unknown>(
  name: UiStepName,
  opts: {
    call: (ctx: ActionContext<I, R>) => ApiCall
    /** The failure the request gets without being sent, or `null` to send it. */
    refuse?: (ctx: ActionContext<I, R>) => ApiFailure | null
    onSuccess: (ctx: ActionContext<I, R>, value: T) => void
    onError?: (ctx: ActionContext<I, R>, err: ApiFailure) => void
    corrects?: ((t: Translate, ctx: ActionContext<I, R>) => CorrectedNames) | false
    /** Asks before the request deletes stored content; a no ends the action as `declined`, which is no failure. */
    agree?: (ctx: ActionContext<I, R>, parts: DeletedParts) => Promise<boolean>
  },
): ActionStep<I, R> {
  return defineUiStep<I, R>(name, async (ctx) => {
    const refusal = opts.refuse?.(ctx) ?? null
    if (refusal !== null) return opts.onError?.(ctx, refusal)
    const call = opts.call(ctx)
    const { agree } = opts
    let declined = false
    try {
      const done = await withConsent(
        (consent) =>
          ctx.input.deps.api<T>(call.route, {
            body: call.body,
            query: 'dropUndeclared' in consent ? { ...call.query, ...consent } : call.query,
            ...(call.changesNothing ? { changesNothing: true } : {}),
          }),
        agree && ((parts) => agree(ctx, parts)),
      )
      if (done === null) declined = true
      else {
        if (opts.corrects !== false)
          sayCorrections(ctx.input.deps, [{ answer: done.answer }], opts.corrects?.(ctx.input.deps.t, ctx))
        opts.onSuccess(ctx, done.answer)
      }
    } catch (e) {
      if (!opts.onError) throw e
      opts.onError(ctx, named(toApiFailure(e), call))
    }
    if (declined) ctx.fail('guard.removal', { declined: true })
  })
}

/** Sends one request per item; what the server corrected in the value all of them carry is said once in a toast. */
export function apiEach<I extends WithDeps, R = unknown, T = unknown>(
  name: UiStepName,
  opts: {
    items: (ctx: ActionContext<I, R>) => readonly string[]
    call: (ctx: ActionContext<I, R>, id: string) => ApiCall
    policy: 'continue' | 'stop'
    /** Whether a failure ends the run although `policy` goes on; the items not sent are then `left` in the report. */
    stops?: (item: EachItemResult<T>) => boolean
    onItemError?: (ctx: ActionContext<I, R>, item: EachItemResult<T>) => void
    /** Whether a failed item is sent again after the `pending` ones; asked only while items have succeeded since its last attempt. */
    defer?: (ctx: ActionContext<I, R>, item: EachItemResult<T>, pending: readonly string[]) => boolean
    /** The failure an item gets without its request being sent, or `null` to send it. */
    refuse?: (ctx: ActionContext<I, R>, id: string) => Omit<EachItemResult<T>, 'id' | 'ok'> | null
    onDone: (ctx: ActionContext<I, R>, report: EachReport<T>) => void
    /** Called after every item with the number handled so far and the total. */
    onProgress?: (ctx: ActionContext<I, R>, done: number, total: number) => void
    /** Once aborted, the remaining items are not sent; the report says `cancelled`. */
    signal?: (ctx: ActionContext<I, R>) => AbortSignal | undefined
    corrects?: (t: Translate, ctx: ActionContext<I, R>) => CorrectedNames
  },
): ActionStep<I, R> {
  return defineUiStep<I, R>(name, async (ctx) => {
    const results: EachItemResult<T>[] = []
    let succeeded = 0
    let failed = 0
    let lastMessage: string | null = null
    let firstFailure: EachItemResult<T> | null = null
    let cancelled = false
    let left: string[] = []
    const items = opts.items(ctx)
    const signal = opts.signal?.(ctx)

    const attempt = async (id: string): Promise<EachItemResult<T>> => {
      const refusal = opts.refuse?.(ctx, id) ?? null
      if (refusal !== null) return { id, ok: false, ...refusal }
      const call = opts.call(ctx, id)
      try {
        return { id, ok: true, value: await ctx.input.deps.api<T>(call.route, { body: call.body, query: call.query }) }
      } catch (e) {
        return { id, ok: false, ...named(toApiFailure(e), call) }
      }
    }

    const queue = [...items]
    const deferredAt = new Map<string, number>()
    for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
      if (signal?.aborted) {
        cancelled = true
        break
      }
      const item = await attempt(id)
      if (!item.ok && deferredAt.get(id) !== succeeded && opts.defer?.(ctx, item, queue) === true) {
        deferredAt.set(id, succeeded)
        queue.push(id)
        continue
      }
      results.push(item)
      if (item.ok) succeeded++
      else {
        failed++
        lastMessage = item.message ?? null
        firstFailure ??= item
        opts.onItemError?.(ctx, item)
      }
      opts.onProgress?.(ctx, results.length, items.length)
      if (!item.ok && opts.policy === 'stop') break
      if (!item.ok && opts.stops?.(item) === true) {
        left = queue
        break
      }
    }

    sayCorrections(
      ctx.input.deps,
      results.map(({ value }) => ({ answer: value })),
      opts.corrects?.(ctx.input.deps.t, ctx),
    )
    opts.onDone(ctx, {
      results,
      succeeded,
      failed,
      lastMessage,
      firstFailure,
      ...(cancelled ? { cancelled } : {}),
      ...(left.length > 0 ? { left } : {}),
    })
  })
}

export function referencesPrecheck<I extends WithDeps, R = unknown>(
  name: UiStepName,
  opts: {
    /** The route that answers for one id, asked once per id when `many` is missing. */
    capability: (ctx: ActionContext<I, R>) => Capability | undefined
    /** The route that answers for several ids, asked in blocks of 200. */
    many?: (ctx: ActionContext<I, R>) => Capability | undefined
    ids: (ctx: ActionContext<I, R>) => readonly string[]
    /** The language whose removal is asked about, for a check of one id; the route of that id is asked then. */
    translationLocale?: (ctx: ActionContext<I, R>) => string | undefined
    onError: 'stop' | 'skip'
    onDone: (ctx: ActionContext<I, R>, report: PrecheckReport) => void
  },
): ActionStep<I, R> {
  return defineUiStep<I, R>(name, async (ctx) => {
    const one = opts.capability(ctx)
    const locale = opts.ids(ctx).length === 1 && one !== undefined ? opts.translationLocale?.(ctx) : undefined
    const many = locale === undefined ? opts.many?.(ctx) : undefined
    if (one === undefined && many === undefined) {
      opts.onDone(ctx, { byId: new Map(), refusals: new Map(), counts: new Map(), checked: false, verifiable: false })
      return
    }

    const byId = new Map<string, ReferenceTo[]>()
    const refusals = new Map<string, DeleteRefusal[]>()
    const counts = new Map<string, DeleteCounts>()
    let checked = true
    let translation: TranslationRefusal[] | undefined
    let pause: ServerPause | null = null

    const lookUp = async (ids: readonly string[]) => {
      if (many !== undefined) {
        const answer = await ctx.input.deps.api<ReferrersManyAnswer>(routeFrom(many), { query: { ids: ids.join(',') } })
        for (const id of ids) {
          byId.set(id, answer.referrers[id] ?? [])
          const refused = answer.refusals?.[id]
          if (refused !== undefined) refusals.set(id, refused)
          counts.set(id, { total: answer.total?.[id], hidden: answer.hidden?.[id], losing: answer.losingAddress?.[id] })
        }
        return
      }
      if (one === undefined) return
      for (const id of ids) {
        const answer =
          locale === undefined
            ? await ctx.input.deps.api<ReferrersAnswer>(routeFrom(one, { id }))
            : await ctx.input.deps.api<ReferrersAnswer>(routeFrom(one, { id }), { query: { locale } })
        if (locale !== undefined && answer.translation?.locale === locale) translation = answer.translation.refusals
        byId.set(id, answer.referrers)
        if (answer.refusals !== undefined) refusals.set(id, answer.refusals)
        counts.set(id, { total: answer.total, hidden: answer.hidden, losing: answer.losingAddress })
      }
    }

    const ids = opts.ids(ctx)
    for (const block of many === undefined ? ids.map((id) => [id]) : inBlocks(ids)) {
      try {
        await lookUp(block)
      } catch (e) {
        checked = false
        pause ??= pauseOf(toApiFailure(e))
        const code = apiErrorCode(e)
        if (code === 'FORBIDDEN' || code === 'UNAUTHENTICATED') {
          opts.onDone(ctx, {
            byId: new Map(),
            refusals: new Map(),
            counts: new Map(),
            checked: false,
            verifiable: true,
            ...(code === 'UNAUTHENTICATED' ? { sessionExpired: true } : {}),
          })
          return
        }
        if (opts.onError === 'stop') break
      }
    }

    opts.onDone(ctx, {
      byId,
      refusals,
      counts,
      checked,
      verifiable: true,
      ...(translation === undefined ? {} : { translation }),
      ...(pause === null ? {} : { pause }),
    })
  })
}
