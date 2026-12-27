import { onUnmounted, ref, watch, type Ref } from 'vue'
import { evenColumns } from '../utils/even-columns'

/**
 * How many equal shares a wrapping row of items takes per line, so its lines hold them evenly; `null` while unmeasured.
 * `minimum` is the narrowest width of one item in `rem`.
 */
export function useEvenColumns(target: Readonly<Ref<HTMLElement | null>>, minimum: `${number}rem`): Ref<number | null> {
  const columns = ref<number | null>(null)
  let detach: (() => void) | null = null

  function attach(el: HTMLElement): () => void {
    const measure = () => {
      const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
      columns.value = evenColumns(el.clientWidth, Number.parseFloat(minimum) * rem, el.children.length)
    }
    const sizes = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    sizes?.observe(el)
    const changes = typeof MutationObserver === 'undefined' ? null : new MutationObserver(measure)
    changes?.observe(el, { childList: true })
    measure()
    return () => {
      sizes?.disconnect()
      changes?.disconnect()
    }
  }

  const stop = watch(
    target,
    (el) => {
      detach?.()
      detach = el === null ? null : attach(el)
    },
    { flush: 'post', immediate: true },
  )
  onUnmounted(() => {
    stop()
    detach?.()
    detach = null
  })

  return columns
}
