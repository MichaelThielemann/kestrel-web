import { nextTick, ref } from 'vue'
import type { Ref } from 'vue'
import { goToPlace, type PlaceForm } from '../utils/go-to-place'
import { afterToastsPainted, revealAboveToasts } from '../utils/reveal-above-toasts'
import { revealInvalid } from '../utils/reveal'
import type { LimitPlace } from './useEditFormValidation'

export interface UseEditorNoticesOptions {
  places: Readonly<Ref<readonly LimitPlace[]>>
  blocked: Readonly<Ref<boolean>>
  revealBlock: (blockId: string) => void
  /** What the editor's document holds, to lead to a place in it. */
  form: () => Omit<PlaceForm, 'showBlock'>
}

/** The notices above the editor's form: the jump to a limit, `leadTo` for the place a JSON Pointer names, and the focus on what a save refused. */
export function useEditorNotices(opts: UseEditorNoticesOptions) {
  const formEl = ref<HTMLFormElement | null>(null)

  function leadTo(pointer: string) {
    if (formEl.value) void goToPlace(formEl.value, pointer, { ...opts.form(), showBlock: opts.revealBlock })
  }

  function showLimit(place: LimitPlace) {
    if (place.pointer !== undefined) {
      leadTo(place.pointer)
      return
    }
    if (place.blockId !== undefined) {
      opts.revealBlock(place.blockId)
      return
    }
    const cell = formEl.value?.querySelector<HTMLElement>(`[data-field-key="${CSS.escape(place.field ?? '')}"]`)
    const target = cell?.querySelector<HTMLElement>('button:not([disabled]), input, select, textarea, [tabindex]')
    if (!target) return
    target.focus({ preventScroll: true })
    afterToastsPainted(() => void revealAboveToasts(target))
  }

  async function focusFirstInvalid() {
    await nextTick()
    if (formEl.value) revealInvalid(formEl.value)
    await nextTick()
    if (opts.blocked.value && !formEl.value?.querySelector('[aria-invalid="true"]:not([data-block-id])')) {
      formEl.value?.querySelector<HTMLElement>('.editor__limits-places a')?.focus()
      return
    }
    const target = formEl.value?.querySelector<HTMLElement>('[aria-invalid="true"]:not([data-block-id])')
      ?? formEl.value?.querySelector<HTMLElement>('[data-row-invalid] > .ui-sort-row__head > .ui-repeater__toggle')
    if (!target) {
      const notice = formEl.value?.querySelector<HTMLElement>('.editor__notices [role="alert"]')
      if (notice && typeof notice.scrollIntoView === 'function') notice.scrollIntoView({ block: 'nearest' })
      return
    }
    target.focus({ preventScroll: true })
    afterToastsPainted(() => void revealAboveToasts(target))
  }

  return { formEl, showLimit, leadTo, focusFirstInvalid }
}
