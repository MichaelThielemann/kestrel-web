import { nextTick, ref } from 'vue'
import type { Ref } from 'vue'
import { goToPlace, goToReachable, refusedControl, type PlaceForm } from '../utils/go-to-place'
import { afterToastsPainted, revealAboveToasts } from '../utils/reveal-above-toasts'
import { pointersOf, type DisplayText } from '../utils/display-text'
import { revealInvalid } from '../utils/reveal'
import type { LimitPlace } from './useLimitPlaces'

export interface UseEditorNoticesOptions {
  places: Readonly<Ref<readonly LimitPlace[]>>
  /** Whether the blocks cannot be saved although nothing in the form is marked. */
  blocked?: () => boolean
  revealBlock: (blockId: string) => void
  /** What the editor's document holds, to lead to a place in it. */
  form: () => Omit<PlaceForm, 'showBlock'>
  /** The notice of the form; a refused save leads to the first of its places that is on screen. */
  notice?: () => DisplayText
}

/** The notices above the editor's form: the jump to a limit, `leadTo` for the place a JSON Pointer names, and the focus on what a save refused. */
export function useEditorNotices(opts: UseEditorNoticesOptions) {
  const formEl = ref<HTMLFormElement | null>(null)

  const placeForm = (): PlaceForm => ({ ...opts.form(), showBlock: opts.revealBlock })

  function leadTo(pointer: string) {
    if (formEl.value) void goToPlace(formEl.value, pointer, placeForm())
  }

  function showLimit(place: LimitPlace) {
    leadTo(place.pointer)
  }

  async function focusFirstInvalid() {
    await nextTick()
    if (formEl.value) revealInvalid(formEl.value)
    await nextTick()
    if (
      formEl.value &&
      (await goToReachable(formEl.value, pointersOf(opts.notice?.() ?? ''), placeForm(), { marks: false }))
    )
      return
    const unshown = formEl.value?.querySelector<HTMLElement>('.editor__unshown-lead[data-stops-save]')
    if (opts.blocked?.() && !formEl.value?.querySelector('[aria-invalid="true"]:not([data-block-id])')) {
      formEl.value?.querySelector<HTMLElement>('.editor__limits--blocking .editor__limits-places a')?.focus()
      return
    }
    const target =
      (formEl.value && refusedControl(formEl.value)) ??
      formEl.value?.querySelector<HTMLElement>('[data-row-invalid] > .ui-sort-row__head > .ui-repeater__toggle')
    if (!target) {
      const notice = formEl.value?.querySelector<HTMLElement>('.editor__notices [role="alert"]')
      if (notice && typeof notice.scrollIntoView === 'function') notice.scrollIntoView({ block: 'nearest' })
      unshown?.focus()
      return
    }
    target.focus({ preventScroll: true })
    afterToastsPainted(() => void revealAboveToasts(target))
  }

  return { formEl, showLimit, leadTo, focusFirstInvalid }
}
