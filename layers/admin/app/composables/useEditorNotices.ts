import { nextTick, onUnmounted, ref, watch } from 'vue'
import type { Ref } from 'vue'
import { afterToastsPainted, revealAboveToasts } from '../utils/reveal-above-toasts'
import { revealInvalid } from '../utils/reveal'
import type { LimitPlace } from './useEditFormValidation'

export interface UseEditorNoticesOptions {
  places: Readonly<Ref<readonly LimitPlace[]>>
  blocked: Readonly<Ref<boolean>>
  revealBlock: (blockId: string) => void
}

/** The notices above the editor's form: their sticky height, the jump to a limit and the focus on what a save refused. */
export function useEditorNotices(opts: UseEditorNoticesOptions) {
  const formEl = ref<HTMLFormElement | null>(null)
  const noticesEl = ref<HTMLElement | null>(null)
  let noticesObserver: ResizeObserver | null = null

  function publishNoticesHeight() {
    const el = noticesEl.value
    const sticky = el !== null && (opts.places.value.length > 0 || el.querySelector('.editor__error') !== null)
    formEl.value?.style.setProperty('--editor-notices-h', sticky ? `${el.offsetHeight}px` : '0px')
  }

  watch(noticesEl, (el, previous) => {
    if (previous) noticesObserver?.unobserve(previous)
    if (el && typeof ResizeObserver !== 'undefined') {
      noticesObserver ??= new ResizeObserver(publishNoticesHeight)
      noticesObserver.observe(el)
    }
    publishNoticesHeight()
  }, { flush: 'post' })
  watch(() => opts.places.value.length > 0, publishNoticesHeight, { flush: 'post' })
  onUnmounted(() => {
    noticesObserver?.disconnect()
    noticesObserver = null
  })

  function showLimit(place: LimitPlace) {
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
      formEl.value?.querySelector<HTMLElement>('.editor__limits-places button')?.focus()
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

  return { formEl, noticesEl, showLimit, focusFirstInvalid }
}
