import { nextTick } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { BlockRow } from './block-tree'
import { REVEAL_EVENT } from './reveal'
import { afterToastsPainted, revealAboveToasts } from './reveal-above-toasts'

export interface PlaceForm {
  blocksField: string
  values: Record<string, unknown>
  /** Brings the fields of the block `id` on screen; `''` brings the page's own fields. */
  showBlock: (id: string) => void
}

/** The elements of a field a person can change its value with or move to. */
export const FIELD_CONTROLS =
  'input:not([type="hidden"]):not([type="file"]), textarea, select, button:not([disabled], .ui-field-help), [contenteditable="true"], [tabindex]:not([tabindex="-1"])'
const MARK = 'data-place-mark'

function located(pointer: string, form: PlaceForm): { block: string; path: string[] } {
  const tokens = pointer
    .split('/')
    .slice(1)
    .map((token) => token.replace(/~1/g, '/').replace(/~0/g, '~'))
  if (tokens[0] !== form.blocksField || tokens.length < 2) return { block: '', path: tokens }
  let list = boundaryCast<BlockRow[] | undefined>(form.values[form.blocksField], 'json')
  let node = list?.[Number(tokens[1])]
  let at = 2
  while (tokens[at] === 'slots') {
    list = boundaryCast<BlockRow[] | undefined>(node?.slots?.[tokens[at + 1] ?? ''], 'json')
    node = list?.[Number(tokens[at + 2])]
    at += 3
  }
  if (tokens[at] === 'props') at += 1
  return { block: node?.id ?? '', path: tokens.slice(at) }
}

function cellOf(scope: Element, row: Element | null, name: string): HTMLElement | undefined {
  return [...scope.querySelectorAll<HTMLElement>(`[data-field-key="${CSS.escape(name)}"]`)].find(
    (cell) => cell.closest('.ui-repeater__row') === row,
  )
}

function rowAt(list: Element, index: number): Element | null | undefined {
  const entry = list.querySelector('.ui-repeater__rows, .ui-sort-list__rows')?.children[index]
  return entry?.matches('.ui-sort-row') ? entry : entry?.querySelector('.ui-repeater__row')
}

function mark(root: Element, place: Element): void {
  for (const before of root.querySelectorAll(`[${MARK}]`)) before.removeAttribute(MARK)
  place.setAttribute(MARK, '')
  const release = (event: Event) => {
    const next = event instanceof FocusEvent ? event.relatedTarget : null
    if (next instanceof Node ? place.contains(next) : !document.hasFocus()) return
    place.removeAttribute(MARK)
    root.removeEventListener('focusout', release)
  }
  root.addEventListener('focusout', release)
}

const inRow = (held: Element, row: Element | null, selector: string) =>
  [...held.querySelectorAll<HTMLElement>(selector)].find((found) => found.closest('.ui-repeater__row') === row)

const MARKED = '[aria-invalid="true"]:not([data-block-id]), .ui-sort-list__rows > .is-invalid'

function takesFocus(marked: HTMLElement): HTMLElement | null {
  if (marked.matches('.ui-sort-row')) return marked.querySelector<HTMLElement>('.ui-sort-row__warning')
  if (marked.matches(FIELD_CONTROLS)) return marked
  return marked.matches('[role="list"]') ? null : marked.querySelector<HTMLElement>(FIELD_CONTROLS)
}

/** The control that takes the focus for the first mark under `scope`, past a list or a group that carries the mark as a whole. */
export function refusedControl(
  scope: Element,
  within: (marked: HTMLElement) => boolean = () => true,
): HTMLElement | undefined {
  for (const marked of scope.querySelectorAll<HTMLElement>(MARKED)) {
    const control = within(marked) ? takesFocus(marked) : null
    if (control) return control
  }
  return undefined
}

const refusedItself = (held: Element, row: Element | null) =>
  refusedControl(held, (marked) => marked.closest('.ui-repeater__row') === row) ??
  (inRow(held, row, '.ui-repeater[data-invalid="true"]') && inRow(held, row, '.ui-repeater__add'))

const reveal = (target: Element) => target.dispatchEvent(new CustomEvent(REVEAL_EVENT, { bubbles: true }))

const FRAMES = 60

async function rendered<T>(find: () => T | null | undefined): Promise<T | undefined> {
  for (let frame = 0; frame < FRAMES; frame += 1) {
    const found = find()
    if (found) return found
    await new Promise((resolve) => requestAnimationFrame(resolve))
  }
  return undefined
}

const ANSWER_MS = 15_000

const loading = (place: Element) => place.closest('.field-media[aria-busy="true"]') !== null

const warningOf = (place: Element) =>
  place.matches('.ui-repeater__row') ? null : place.querySelector<HTMLElement>('.ui-sort-row__warning')

async function followWarning(place: Element, held: HTMLElement): Promise<void> {
  const until = performance.now() + ANSWER_MS
  while (place.isConnected && loading(place) && performance.now() < until)
    await new Promise((resolve) => requestAnimationFrame(resolve))
  await nextTick()
  if (document.activeElement === held) warningOf(place)?.focus({ preventScroll: true })
}

let chosen = 0

/**
 * Takes the editor to the place a JSON Pointer of the document names and marks it until the focus leaves it: its block,
 * its field or, where it ends at a row or at a file of a list, that row or file. The rows around it open. A list that is
 * refused itself is gone to before what is refused in its rows. `marks: false` leaves the mark out at a place that is refused
 * itself and shows so. Returns whether the place is on screen, also where another was asked for meanwhile.
 */
export async function goToPlace(
  root: Element,
  pointer: string,
  form: PlaceForm,
  { marks = true }: { marks?: boolean } = {},
): Promise<boolean> {
  const choice = ++chosen
  const { block, path } = located(pointer, form)
  form.showBlock(block)
  await nextTick()
  const scope = await rendered(() =>
    block ? root.querySelector(`.block-fields[data-history-panel="${CSS.escape(block)}"]`) : root,
  )
  if (!scope) return choice !== chosen
  let row: Element | null = null
  let ended: Element | undefined
  let cell = path[0] === undefined ? undefined : await rendered(() => cellOf(scope, null, path[0] ?? ''))
  for (let at = 1; cell && at < path.length; at += 2) {
    const list: Element = cell
    const next: Element | undefined = await rendered(() => rowAt(list, Number(path[at])))
    if (!next) break
    reveal(next)
    await nextTick()
    row = next
    const name = path[at + 1]
    if (name === undefined) {
      ended = next
      break
    }
    cell = (await rendered(() => cellOf(next, row, name))) ?? cell
  }
  if (cell && !ended) reveal(cell)
  await nextTick()
  const held: Element | undefined = ended ?? cell
  const cause = ended && warningOf(ended)
  const from = ended?.querySelector('[data-field-key]') ?? held
  const control =
    from &&
    (cause ??
      (await rendered(
        () => from.querySelector<HTMLElement>(FIELD_CONTROLS) ?? from.querySelector<HTMLElement>('[tabindex]'),
      )))
  const refused = held ?? (path.length ? undefined : scope)
  const invalid = (held && refusedItself(held, row)) ?? (refused && refusedControl(refused))
  const retry = held?.querySelector<HTMLElement>('.media-upload-row__retry')
  const title = scope.querySelector<HTMLElement>('.block-fields__title')
  const target = invalid ?? retry ?? control ?? title
  if (choice !== chosen) return true
  if (!target) return false
  if (marks || !invalid) mark(root, held ?? target.closest('[data-field-key]') ?? target)
  target.focus({ preventScroll: true })
  afterToastsPainted(() => void revealAboveToasts(target))
  if (ended && !cause && loading(ended)) void followWarning(ended, target)
  return true
}

/** Goes to the first of `pointers` that is on screen, from `from` on and past the last to those before it. Returns whether there is one. */
export async function goToReachable(
  root: Element,
  pointers: readonly string[],
  form: PlaceForm,
  { from, marks }: { from?: string; marks?: boolean } = {},
): Promise<boolean> {
  const start = Math.max(0, from === undefined ? 0 : pointers.indexOf(from))
  for (const pointer of [...pointers.slice(start), ...pointers.slice(0, start)])
    if (await goToPlace(root, pointer, form, { marks })) return true
  return false
}
