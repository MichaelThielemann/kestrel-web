/** A field the focus has left: `name` in the document, or in the block `blockId`. */
export interface LeftField {
  name: string
  blockId?: string
}

/** The cell of the field of `form` that holds `target`: of the outermost one, where a field holds rows with fields of their own. */
export function fieldCell(target: EventTarget | null, form: Element): HTMLElement | null {
  let cell: HTMLElement | null = null
  const from = target instanceof Element ? target : null
  for (
    let next = from?.closest<HTMLElement>('[data-field-key]');
    next && form.contains(next);
    next = next.parentElement?.closest<HTMLElement>('[data-field-key]')
  )
    cell = next
  return cell
}

/**
 * The field of the document or of a block the focus leaves for another place of `form`; null while it stays in the field,
 * in a row of it or in a window or list opened from there.
 */
export function leftField(event: FocusEvent, form: Element): LeftField | null {
  const cell = fieldCell(event.target, form)
  const name = cell?.dataset.fieldKey
  if (!cell || !name || !document.hasFocus()) return null
  const to = event.relatedTarget
  if (to instanceof Element && (cell.contains(to) || !form.contains(to))) return null
  const blockId = cell.closest<HTMLElement>('[data-history-panel]')?.dataset.historyPanel
  return blockId ? { name, blockId } : { name }
}
