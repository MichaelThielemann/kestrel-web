import { onMounted, onUnmounted, type Ref } from 'vue'
import { clearsSelection } from '../utils/selection-keys'

const OVERLAY = '[role="dialog"], [role="alertdialog"], dialog[open], [data-dismissable-layer]'

/** Clears the selection of a list view on Escape pressed below its title bar, or with focus on nothing more specific than the page around the view while no overlay is open. */
export function useSelectionEscape(root: Ref<HTMLElement | null>, active: () => boolean, clear: () => void) {
  function onKeydown(event: KeyboardEvent) {
    const view = root.value
    const target = event.target
    if (!view || !(target instanceof Element) || view.closest('[inert]') || !clearsSelection(event) || !active()) return
    const inside = view.contains(target) && !target.closest('.admin-bar')
    const around = target !== view && target.contains(view) && !document.querySelector(OVERLAY)
    if (inside || around) clear()
  }
  onMounted(() => document.addEventListener('keydown', onKeydown))
  onUnmounted(() => document.removeEventListener('keydown', onKeydown))
}
