import { getCurrentInstance, nextTick, ref, type ComponentInternalInstance, type Ref } from 'vue'
import { useT } from './useT'

const caughtNothing = (element: Element | null): boolean => element === null || element.matches('body, [role="dialog"]')

const regions = new WeakMap<ComponentInternalInstance, Ref<string>>()

function sharedRegion(): Ref<string> {
  const owner = getCurrentInstance()
  if (!owner) return ref('')
  const held = regions.get(owner) ?? ref('')
  regions.set(owner, held)
  return held
}

/**
 * The retry of a panel whose content failed to load. Once `load` succeeds, which `failed` tells, `recovered` says so for
 * a live region; all retries of one component share it, so each of them empties the region before it speaks and a
 * second success is heard again; retries that run at the same time are announced once. The title of `panel` takes the focus when the retry button has left the page and the focus is on
 * nothing, or when the load succeeded and the focus is still on the button. No focus is moved while a button that never
 * had it is still there, as after a pointer click in Safari, or once the focus was taken elsewhere. `reload` knows its
 * button from the click event; without one it takes the element that has the focus.
 */
export function useLoadRetry(
  load: () => Promise<unknown>,
  failed: () => boolean,
  panel: Ref<{ focusTitle: () => void } | null>,
) {
  const { t } = useT()
  const reloading = ref(false)
  const recovered = sharedRegion()

  async function reload(event?: Event): Promise<void> {
    const focused = document.activeElement
    const button =
      event?.currentTarget instanceof Element ? event.currentTarget : caughtNothing(focused) ? null : focused
    reloading.value = true
    recovered.value = ''
    try {
      await load()
    } finally {
      reloading.value = false
    }
    const loaded = !failed()
    if (loaded) recovered.value = t('common.reloaded')
    await nextTick()
    const holder = document.activeElement
    if (caughtNothing(holder) ? !button?.isConnected : loaded && holder === button) panel.value?.focusTitle()
  }

  return { reloading, recovered, reload }
}
