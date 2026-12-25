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

const CONTROLS = 'input:not([type="hidden"]):not([type="file"]), textarea, select, button:not([disabled]), [contenteditable="true"], [tabindex]'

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

const FRAMES = 60

async function rendered<T>(find: () => T | null | undefined): Promise<T | undefined> {
  for (let frame = 0; frame < FRAMES; frame += 1) {
    const found = find()
    if (found) return found
    await new Promise((resolve) => requestAnimationFrame(resolve))
  }
  return undefined
}

let chosen = 0

/** Takes the editor to the place a JSON Pointer of the document names: its block, the rows around it, its field or, where it ends at a row, that row. */
export async function goToPlace(root: Element, pointer: string, form: PlaceForm): Promise<void> {
  const choice = ++chosen
  const { block, path } = located(pointer, form)
  form.showBlock(block)
  await nextTick()
  const scope = await rendered(() => (block ? root.querySelector(`.block-fields[data-history-panel="${CSS.escape(block)}"]`) : root))
  if (!scope) return
  let row: Element | null = null
  let ended: Element | undefined
  let cell = path[0] === undefined ? undefined : await rendered(() => cellOf(scope, null, path[0] ?? ''))
  for (let at = 1; cell && at < path.length; at += 2) {
    const list: Element = cell
    const next: Element | undefined = await rendered(() => list.querySelector('.ui-repeater__rows')?.children[Number(path[at])]?.querySelector('.ui-repeater__row'))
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
  const control = held && await rendered(() => (ended?.querySelector('[data-field-key]') ?? held).querySelector<HTMLElement>(CONTROLS))
  const invalid = (held ?? (path.length ? undefined : scope))?.querySelector<HTMLElement>('[aria-invalid="true"]')
  const retry = held?.querySelector<HTMLElement>('.media-upload-row__retry')
  const target = invalid ?? retry ?? control ?? scope.querySelector<HTMLElement>('.block-fields__title')
  if (!target || choice !== chosen) return
  target.focus({ preventScroll: true })
  afterToastsPainted(() => void revealAboveToasts(target))
}
