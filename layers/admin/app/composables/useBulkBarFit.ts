import { computed, nextTick, ref, watch, type Ref } from 'vue'
import type { BulkAction } from '../utils/bulk-actions'
import { focusLost } from './useMediaKeyboard'

/** The `data-bulk-key` of the button that opens the overflow menu of a selection bar. */
export const BULK_MORE = 'more'
const CLEAR = ':clear'

export interface BulkMenu {
  isOpen: () => boolean
  close: () => void
}

interface Form {
  stacked: boolean
  folded: number
  short?: boolean
  bare?: boolean
  tight?: boolean
}

interface Before {
  key: string | undefined
  open: boolean
  shape: string
  hidden: string[]
  order: string[]
}

/** Picks the widest form of a selection bar in which its content fits two lines: the actions after the first fold into a menu, the destructive ones last, one that shows its progress and one beside the count never, and the spacing stays the same in every form. Keeps focus on the action it was on, or on the menu button that took that action in. An action that leaves the bar once it has run passes focus to the next one that is not destructive and can be used, or to the clear button. */
export function useBulkBarFit(bar: Ref<HTMLElement | null>, actions: () => readonly BulkAction[]) {
  const form = ref<Form>({ stacked: false, folded: 0 })
  const settled = ref(0)
  const menuUsed = ref(false)
  const cut = ref(new Set<string>())
  const menu = ref<BulkMenu | null>(null)

  const inRow = computed(() => actions().filter((action) => action.beside !== true))
  const foldable = computed(() =>
    inRow.value.filter((action, index) => index > 0 && !action.danger && action.progress === undefined),
  )
  const dangers = computed(() => inRow.value.filter((action, index) => index > 0 && action.danger))
  const menuAt = computed(() => (foldable.value.at(-1) ?? dangers.value[0])?.key)
  const foldedActions = (count: number) =>
    count > 0 ? [...foldable.value.slice(-count), ...(count > foldable.value.length ? dangers.value : [])] : []
  const keysFolded = (count: number) => foldedActions(count).map((action) => action.key)
  const folded = computed(() => new Set(keysFolded(form.value.folded)))
  const inMenu = computed(() => foldedActions(settled.value))

  let run = 0
  let before: Before | null = null
  let redirect: string | null = null
  let ran: string | undefined

  const nodeOf = (key: string | undefined) =>
    key === CLEAR
      ? (bar.value?.querySelector<HTMLElement>('.ui-bulkbar__clear') ?? undefined)
      : Array.from(bar.value?.querySelectorAll<HTMLElement>('[data-bulk-key]') ?? []).find(
          (node) => node.dataset.bulkKey === key,
        )

  function overflows(): boolean {
    const node = bar.value
    if (!node) return false
    return [
      node,
      ...node.querySelectorAll<HTMLElement>('.ui-bulkbar__head, .ui-bulkbar__count, .ui-bulkbar__actions'),
    ].some((part) => part.scrollWidth > part.clientWidth)
  }

  function snapshot(): Before {
    const active = document.activeElement
    const key = active instanceof HTMLElement && bar.value?.contains(active) ? active.dataset.bulkKey : undefined
    return {
      key,
      open: menu.value?.isOpen() ?? false,
      shape: `${form.value.stacked}-${form.value.folded}`,
      hidden: keysFolded(form.value.folded),
      order: [],
    }
  }

  function successor(from: Before, key: string): string | undefined {
    if (key === BULK_MORE) return form.value.folded ? BULK_MORE : from.hidden[0]
    return folded.value.has(key) ? BULK_MORE : key
  }

  function passFocusOn(from: Before, gone: string) {
    const harmless = new Set(
      actions()
        .filter((action) => !action.danger && action.disabled !== true)
        .map((action) => action.key),
    )
    const at = from.order.indexOf(gone)
    const next =
      [...from.order.slice(at + 1), ...from.order.slice(0, at).reverse()].find((key) => harmless.has(key)) ?? CLEAR
    redirect = folded.value.has(next) ? BULK_MORE : next
    if (focusLost()) nodeOf(redirect)?.focus({ preventScroll: true })
  }

  function keepFocus(from: Before) {
    const gone = [ran, from.key].find(
      (key) =>
        key !== undefined &&
        key !== BULK_MORE &&
        from.order.includes(key) &&
        !actions().some((action) => action.key === key),
    )
    ran = undefined
    if (gone !== undefined) {
      passFocusOn(from, gone)
      return
    }
    if (from.open) {
      if (from.shape === `${form.value.stacked}-${form.value.folded}`) return
      redirect = successor(from, BULK_MORE) ?? null
      menu.value?.close()
      return
    }
    if (from.key === undefined) return
    const target = nodeOf(successor(from, from.key))
    if (target && document.activeElement !== target) target.focus({ preventScroll: true })
  }

  function cutLabels(): Set<string> {
    const found = new Set<string>()
    for (const node of bar.value?.querySelectorAll<HTMLElement>('[data-bulk-key]') ?? []) {
      const label = node.querySelector<HTMLElement>('.ui-button__label')
      if (label && node.dataset.bulkKey && label.scrollWidth > label.clientWidth) found.add(node.dataset.bulkKey)
    }
    return found
  }

  async function fit() {
    const current = ++run
    before ??= snapshot()
    const count = foldable.value.length
    const all = count + (dangers.value.length > 0 ? 1 : 0)
    const forms: Form[] = [
      { stacked: false, folded: 0 },
      { stacked: true, folded: 0 },
      ...Array.from({ length: count + 1 }, (_, index) => ({ stacked: true, folded: index, short: true })),
      { stacked: true, folded: count, bare: true, short: true },
      { stacked: true, folded: all, bare: true, short: true },
      { stacked: true, folded: all, bare: true, short: true, tight: true },
    ]
    for (const next of forms) {
      form.value = next
      if (next.folded) menuUsed.value = true
      await nextTick()
      if (current !== run) return
      if (!overflows()) break
    }
    settled.value = form.value.folded
    cut.value = form.value.tight ? cutLabels() : new Set()
    await nextTick()
    if (current !== run || !before) return
    keepFocus(before)
    before = null
  }

  watch(
    () =>
      actions()
        .map((action) => action.key)
        .join('\n'),
    (_, earlier) => {
      before ??= snapshot()
      before.order = earlier.split('\n')
    },
    { flush: 'pre' },
  )

  function runListed(action: BulkAction) {
    ran = action.key
    action.run()
  }

  function onMenuCloseFocus(event: Event) {
    const target = redirect === null ? undefined : nodeOf(redirect)
    redirect = null
    if (!target) return
    event.preventDefault()
    target.focus({ preventScroll: true })
  }

  return { form, folded, inMenu, menuAt, menu, menuUsed, cut, fit, onMenuCloseFocus, runListed }
}
