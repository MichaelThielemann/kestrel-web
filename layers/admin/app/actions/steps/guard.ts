import type { ActionContext, ActionStep } from '#kestrel-core/app/utils/actions'
import { defineUiStep } from '../define'
import { isUnworded } from '../../utils/display-text'
import { changesQuestion } from '../../utils/questions'
import type { BusyPort, ConfirmPort, EachReport, EditFormPort, SaveOutcome, Translate, WithDeps } from '../types'
import { saveOutcome } from './form'
import { lastFailureRefused, lastFailureText, type ItemLead } from './notify'

export function guardUnsaved<I extends { t: Translate; confirm: ConfirmPort }, R = unknown>(): ActionStep<I, R> {
  return defineUiStep<I, R>('guard.unsaved', async (ctx) => {
    if (!(await ctx.input.confirm(changesQuestion(ctx.input.t)))) ctx.fail('guard.unsaved')
  })
}

export function guardBypass<I extends { bypassGuard: () => void }, R = unknown>(): ActionStep<I, R> {
  return defineUiStep<I, R>('guard.bypass', (ctx) => {
    ctx.input.bypassGuard()
  })
}

export function guardSelection<I, R = unknown>(
  pick: (ctx: ActionContext<I, R>) => readonly unknown[],
): ActionStep<I, R> {
  return defineUiStep<I, R>('guard.selection', (ctx) => {
    if (pick(ctx).length === 0) ctx.fail('guard.selection')
  })
}

export function guardTab<
  I extends { tabs: readonly string[]; activeTab: string; tab: string },
  R = unknown,
>(): ActionStep<I, R> {
  return defineUiStep<I, R>('guard.tab', (ctx) => {
    const { tabs, activeTab, tab } = ctx.input
    if (!tabs.includes(tab) || tab === activeTab) ctx.fail('guard.tab')
  })
}

export function guardStatus<I extends { form: EditFormPort; status: string }, R = unknown>(): ActionStep<I, R> {
  return defineUiStep<I, R>('guard.status', (ctx) => {
    const { form, status } = ctx.input
    if (form.saving() || !form.workflow() || form.status() === status) ctx.fail('guard.status')
  })
}

/** Asks before `form` takes stored content out in the write that comes next and notes in `out` what the person editing agreed to; false when they want to keep it. */
export async function removalAgreed(form: EditFormPort, out: SaveOutcome, publishing: boolean): Promise<boolean> {
  const live = publishing || form.applyingCopy?.() === true
  const answer = await (out.agreed === undefined
    ? form.confirmRemoval?.(live)
    : form.confirmRemoval?.(live, out.agreed))
  if (typeof answer === 'object') out.agreed = answer
  return answer !== false
}

/** Asks before a save that takes stored content out; a no ends the save as `declined`, which is no failure. */
export function guardRemoval<I extends { form: EditFormPort }>(
  publishing: (input: I) => boolean,
): ActionStep<I, SaveOutcome> {
  return defineUiStep<I, SaveOutcome>('guard.removal', async (ctx) => {
    if (!(await removalAgreed(ctx.input.form, saveOutcome(ctx, 'guard.removal'), publishing(ctx.input))))
      ctx.fail('guard.removal', { declined: true })
  })
}

export function dialogConfirm<I, R = unknown>(pick: (ctx: ActionContext<I, R>) => boolean): ActionStep<I, R> {
  return defineUiStep<I, R>('dialog.confirm', (ctx) => {
    if (!pick(ctx)) ctx.fail('dialog.confirm')
  })
}

export function guardAnySucceeded<I extends WithDeps & { ops: BusyPort }>(
  lead: (input: I) => ItemLead,
): ActionStep<I, EachReport<unknown>> {
  return defineUiStep<I, EachReport<unknown>>('guard.anySucceeded', (ctx) => {
    const report = ctx.result
    if (!report || report.succeeded > 0 || report.failed === 0) return
    const text = lastFailureText(ctx.input.deps.t, report, lead(ctx.input), {
      collection: ctx.input.deps.collectionLabel,
    })
    if (lastFailureRefused(report) && !(text && isUnworded(text))) ctx.input.ops.setError?.(text, 'warning')
    else ctx.input.ops.setError?.(text)
    ctx.input.ops.setSessionExpired?.(report.results.some((item) => !item.ok && item.code === 'UNAUTHENTICATED'))
    ctx.fail(report.lastMessage || 'guard.anySucceeded')
  })
}
