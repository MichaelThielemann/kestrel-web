import { getCurrentInstance, inject, provide, ref, watch, type InjectionKey } from 'vue'

const SPEAK_AGAIN: InjectionKey<() => void> = Symbol('speak-again')

/**
 * For a live region that holds a disclosure: `quiet` while the reader uses the disclosure, so that opening it does not
 * announce the whole region again, until the focus leaves, `content` changes, or a component inside that calls
 * `useSpokenText` shows another text. Bind `onUse` to `focusin` and `click`, `onLeave` to `focusout` of the region.
 */
export function useQuietDisclosure(content?: () => unknown) {
  const quiet = ref(false)
  function onUse(event: Event) {
    const inside = event.type === 'click' ? 'summary' : 'details'
    if (event.target instanceof Element && event.target.closest(inside)) quiet.value = true
  }
  const speakAgain = () => {
    quiet.value = false
  }
  if (content) watch(content, speakAgain)
  if (getCurrentInstance()) provide(SPEAK_AGAIN, speakAgain)
  function onLeave(event: FocusEvent) {
    const region = event.currentTarget
    if (region instanceof Node && !(event.relatedTarget instanceof Node && region.contains(event.relatedTarget)))
      quiet.value = false
  }
  return { quiet, onUse, onLeave }
}

/** For a component that shows `text` inside such a region, whose owner does not know what its slot holds: the region announces again once `text` changes. */
export function useSpokenText(text: () => unknown) {
  const speakAgain = inject(SPEAK_AGAIN, null)
  if (speakAgain) watch(() => JSON.stringify(text()), speakAgain)
}
