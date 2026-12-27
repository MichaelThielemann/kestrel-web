import type { ActionStep } from '#kestrel-core/app/utils/actions'
import { isStaleConflict } from '../../utils/save-conflict'
import { defineUiStep } from '../define'
import type { EditFormPort, SaveFailure, SaveOutcome, WithDeps } from '../types'
import { sendForm } from './api'
import { saveOutcome } from './form'
import { removalAgreed } from './guard'

/** How often a save is sent again on top of changes stored meanwhile before it gives up and reports the conflict. */
export const MAX_REBASES = 2

function staleWrite(form: EditFormPort, failure: SaveFailure | null): boolean {
  if (isStaleConflict(failure)) return true
  return failure?.code === 'NOT_FOUND' && failure.reached !== false && form.mode === 'multi' && form.id !== 'new'
}

/**
 * Follows a write refused because the record changed or disappeared since it was read: reads the record again and,
 * when no field was changed on both sides, carries the form's own edits over onto it and sends the write again.
 * Overlapping edits, a status changed meanwhile, a publish over changes not seen yet and a deleted record go to
 * the person editing through `form.showConflict`. What the other change stored and the form has no field for is asked
 * about before it goes; a no ends the save as `declined`. `publishing` tells a write that puts the record live, `goesLive`
 * also one that is published right after it.
 */
export function formRebase<I extends WithDeps & { form: EditFormPort }>(
  publishing?: (input: I) => boolean,
  goesLive = publishing,
): ActionStep<I, SaveOutcome> {
  return defineUiStep<I, SaveOutcome>('form.rebase', async (ctx) => {
    const { form } = ctx.input
    const out = saveOutcome(ctx, 'form.rebase')

    for (let attempt = 0; attempt < MAX_REBASES && out.failed && staleWrite(form, out.failure); attempt++) {
      if (form.statusAlone?.() === true) {
        await form.freshVersion?.()
        await sendForm(ctx, out)
        continue
      }
      const done = form.replacing?.()
      try {
        let stored
        try {
          stored = await form.readStored()
        } catch {
          return
        }
        if (stored === null) {
          out.conflict = 'gone'
          form.showConflict({ kind: 'gone' })
          return
        }
        const plan = form.rebasePlan(stored, { publishing: publishing?.(ctx.input) === true })
        if (plan.kind === 'overlap') {
          out.conflict = 'overlap'
          form.showConflict({ ...plan, stored })
          return
        }
        form.rebaseOnto(stored, plan.keep)
        if (plan.own !== true) out.merged = true
        if (form.mode === 'multi' && form.dirtyKeys().length === 0) {
          out.record = stored.row
          out.events = null
          out.failure = null
          out.failed = false
          return
        }
        if (!(await removalAgreed(form, out, goesLive?.(ctx.input) === true))) {
          out.declined = true
          out.failure = null
          out.failed = false
          ctx.fail('guard.removal', { declined: true })
        }
        await sendForm(ctx, out)
      } finally {
        done?.()
      }
    }
  })
}
