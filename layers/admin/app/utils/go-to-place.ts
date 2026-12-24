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

const CONTROLS = 'input:not([type="hidden"]), textarea, select, button:not([disabled]), [contenteditable="true"], [tabindex]'

function located(pointer: string, form: PlaceForm): { block: string, path: string[] } {
  const tokens = pointer.split('/').slice(1).map((token) => token.replace(/~1/g, '/').replace(/~0/g, '~'))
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
  return [...scope.querySelectorAll<HTMLElement>(`[data-field-key="${CSS.escape(name)}"]`)].find((cell) => cell.closest('.ui-repeater__row') === row)
}

const reveal = (target: Element) => target.dispatchEvent(new CustomEvent(REVEAL_EVENT, { bubbles: true }))

/** Takes the editor to the place a JSON Pointer of the document names: its block, the rows around it, its field. */
export async function goToPlace(root: Element, pointer: string, form: PlaceForm): Promise<void> {
  const { block, path } = located(pointer, form)
  form.showBlock(block)
  await nextTick()
  await nextTick()
  const scope = block ? root.querySelector(`.block-fields[data-history-panel="${CSS.escape(block)}"]`) : root
  if (!scope) return
  let row: Element | null = null
  let cell = cellOf(scope, row, path[0] ?? '')
  for (let at = 1; cell && at + 1 < path.length; at += 2) {
    const next: Element | undefined = cell.querySelector('.ui-repeater__rows')?.children[Number(path[at])]?.querySelector('.ui-repeater__row') ?? undefined
    if (!next) break
    reveal(next)
    await nextTick()
    row = next
    cell = cellOf(next, row, path[at + 1] ?? '') ?? cell
  }
  if (cell) reveal(cell)
  await nextTick()
  const target = cell?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? cell?.querySelector<HTMLElement>(CONTROLS) ?? scope.querySelector<HTMLElement>('.block-fields__title')
  if (!target) return
  target.focus({ preventScroll: true })
  afterToastsPainted(() => void revealAboveToasts(target))
}
