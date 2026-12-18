import type { ActionStep } from '#kestrel-core/app/utils/actions'
import { isStaleConflict } from '../../utils/save-conflict'
import { defineUiStep } from '../define'
import type { EditFormPort, SaveFailure, SaveOutcome, WithDeps } from '../types'
import { writeForm } from './api'
import { saveOutcome } from './form'

/** How often a save is sent again on top of changes stored meanwhile before it gives up and reports the conflict. */
export const MAX_REBASES = 2

function staleWrite(form: EditFormPort, failure: SaveFailure | null): boolean {
  if (isStaleConflict(failure)) return true
  return failure?.code === 'NOT_FOUND' && failure.reached !== false && form.mode === 'multi' && form.id !== 'new'
}

/**
 * Follows a write refused because the record changed or disappeared since it was read: reads the record again and,
 * when no field was changed on both sides, carries the form's own edits over onto it and sends the write again.
 * Overlapping edits and a deleted record go to the person editing through `form.showConflict`.
 */
export function formRebase<I extends WithDeps & { form: EditFormPort }>(): ActionStep<I, SaveOutcome> {
  return defineUiStep<I, SaveOutcome>('form.rebase', async (ctx) => {
    const { deps, form } = ctx.input
    const out = saveOutcome(ctx, 'form.rebase')

    for (let attempt = 0; attempt < MAX_REBASES && out.failed && staleWrite(form, out.failure); attempt++) {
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
      const plan = form.rebasePlan(stored)
      if (plan.kind === 'overlap') {
        out.conflict = 'overlap'
        form.showConflict({ kind: 'overlap', stored, keep: plan.keep, fields: plan.fields, blocks: plan.blocks })
        return
      }
      form.rebaseOnto(stored, plan.keep)
      out.merged = true
      if (form.mode === 'multi' && form.dirtyKeys().length === 0) {
        out.record = stored.row
        out.events = null
        out.failure = null
        out.failed = false
        return
      }
      await writeForm(deps, form, out)
    }
  })
}
