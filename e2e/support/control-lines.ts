import type { Page } from '@playwright/test'

/** A control that differs in height from its neighbours on purpose. It still shares their centre line. */
export interface LineException {
  /** The control, as a selector. */
  element: string
  /** The only height it may have, in pixels. */
  height: number
  /** Why it differs, and the board that draws it so. */
  reason: string
}

/** What `controlLines` found in one state of a page. */
export interface LineReport {
  /** One entry for each pair on a line that breaks the rule. */
  broken: string[]
  /** The selectors of the exceptions that explain a difference in height. */
  excused: string[]
  /** How many pairs were compared. */
  compared: number
}

/**
 * Compares what stands next to each other on one line in every row of the page. Controls (a field, a select, a
 * button, an icon button, a segmented switch) have the same top and bottom edge; one that matches an exception has the
 * height the exception allows and the same centre. A control that lies on another one, as the buttons of a tree row lie
 * on the row, has its centre to a quarter of a pixel. A line of text, a badge, an icon or a checkbox next to a control has
 * the centre of the control, and so do the icon and the text inside a button, a menu item and an option; a count on the
 * corner of a button is not part of its line. The icon of a notice has the centre of the first line of its text. A
 * dialog and a popover are looked at on their own, never against what lies behind them.
 */
export async function controlLines(page: Page, exceptions: readonly LineException[]): Promise<LineReport> {
  return page.evaluate((allowed) => {
    const LAYER = '[role=dialog], [role=alertdialog], [data-reka-popper-content-wrapper]'
    const FRAME =
      '.ui-datepicker__field, .ui-combobox__anchor, .ui-number-wrap, .ui-btngroup:not(.ui-btngroup--pills), .field-slug, .ui-time__control, .ui-link__text-wrap, .ui-input-wrap, .ui-tabs'
    const CONTROL =
      'button, a.ui-button, a.ui-button--icon, a.ui-button--bare, [role=combobox], [role^=menuitem], [role=option], select, textarea, input:not([type=checkbox], [type=radio], [type=hidden], [type=file], [type=range])'
    const MARK = '.ui-badge, .ui-kbd, .ui-checkbox, .ui-switch__track, input[type=radio], svg'
    const EDGE = 0.5
    const CENTRE = 0.75
    const ON_TOP = 0.25
    const LINE = 44

    interface Atom {
      kind: 'control' | 'mark' | 'text'
      el: Element
      top: number
      bottom: number
      left: number
      right: number
    }

    const drawn = (rect: { width: number; height: number }): boolean => rect.width > 2 && rect.height > 2
    const height = (box: { top: number; bottom: number }): number => box.bottom - box.top
    const middle = (box: { top: number; bottom: number }): number => (box.top + box.bottom) / 2
    const round = (value: number): number => Math.round(value * 100) / 100
    const nameOf = (el: Element): string =>
      el.tagName.toLowerCase() +
      Array.from(el.classList)
        .filter((name) => !name.startsWith('is-'))
        .slice(0, 3)
        .map((name) => `.${name}`)
        .join('')
    const labelOf = (atom: Atom): string =>
      `${atom.kind === 'text' ? 'text in ' : ''}${nameOf(atom.el)} "${(atom.el.getAttribute('aria-label') ?? atom.el.textContent ?? '').trim().slice(0, 24)}"`

    function clipped(el: Element, box: { left: number; right: number; top: number; bottom: number }): boolean {
      for (let parent = el.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
        const style = getComputedStyle(parent)
        if (style.display === 'contents' || style.overflow === 'visible') continue
        const frame = parent.getBoundingClientRect()
        if (
          box.right <= frame.left + 1 ||
          box.left >= frame.right - 1 ||
          box.bottom <= frame.top + 1 ||
          box.top >= frame.bottom - 1
        )
          return true
      }
      return false
    }

    function collect(node: Node, atoms: Atom[], inside: boolean): Atom[] {
      if (node.nodeType === Node.TEXT_NODE) {
        const el = node.parentElement
        if (!el || (node.textContent ?? '').trim() === '') return atoms
        const range = document.createRange()
        range.selectNodeContents(node)
        for (const rect of Array.from(range.getClientRects()).filter(drawn)) {
          const line = atoms.find((atom) => atom.kind === 'text' && atom.el === el && Math.abs(atom.top - rect.top) < 3)
          if (line)
            Object.assign(line, { left: Math.min(line.left, rect.left), right: Math.max(line.right, rect.right) })
          else atoms.push({ kind: 'text', el, top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right })
        }
        return atoms
      }
      if (!(node instanceof Element) || node.matches('iframe, .ProseMirror') || (!inside && node.matches(LAYER)))
        return atoms
      const box = node.getBoundingClientRect()
      const boxless = getComputedStyle(node).display === 'contents'
      if (!boxless && (!drawn(box) || !node.checkVisibility({ visibilityProperty: true, opacityProperty: true })))
        return atoms
      if (!inside && !boxless && node.matches(`${FRAME}, ${CONTROL}, ${MARK}`)) {
        const kind = node.matches(`${FRAME}, ${CONTROL}`) ? 'control' : 'mark'
        if (!clipped(node, box))
          atoms.push({ kind, el: node, top: box.top, bottom: box.bottom, left: box.left, right: box.right })
        return atoms
      }
      node.childNodes.forEach((child) => collect(child, atoms, false))
      return atoms
    }

    function rowOf(a: Element, b: Element): Element | null {
      let row: Element | null = a
      while (row && !row.contains(b)) row = row.parentElement
      while (row && getComputedStyle(row).display === 'contents') row = row.parentElement
      return row
    }

    function unitIn(row: Element, el: Element): Element {
      let unit = el
      while (unit.parentElement && unit !== row && unit.parentElement !== row) unit = unit.parentElement
      return unit
    }

    function textLines(atoms: Atom[]): number {
      return atoms
        .filter((atom) => atom.kind === 'text')
        .reduce<Atom[]>(
          (lines, atom) =>
            lines.some((line) => line.bottom > atom.top + 3 && atom.bottom > line.top + 3) ? lines : [...lines, atom],
          [],
        ).length
    }

    function middleWithinBorders(el: Element): number {
      const box = el.getBoundingClientRect()
      const style = getComputedStyle(el)
      return middle({
        top: box.top + Number.parseFloat(style.borderTopWidth),
        bottom: box.bottom - Number.parseFloat(style.borderBottomWidth),
      })
    }

    function followsOnBaseline(unit: Element, el: Element): boolean {
      return (
        getComputedStyle(unit).alignItems.includes('baseline') &&
        unit !== el &&
        unitIn(unit, el) !== unit.firstElementChild
      )
    }

    const broken = new Set<string>()
    const excused = new Set<string>()
    let compared = 0
    const excuse = (atom: Atom): LineException | undefined =>
      allowed.find((exception) => atom.el.matches(exception.element))

    function compare(a: Atom, b: Atom): void {
      const row = rowOf(a.el, b.el)
      if (!row) return
      const both = a.kind === 'control' && b.kind === 'control'
      const style = getComputedStyle(row)
      if (
        !both &&
        (!/^(inline-)?(flex|grid)$|^table-row$/.test(style.display) || style.alignItems.includes('baseline'))
      )
        return
      const limit = both ? 2 * LINE : LINE
      const units = [a, b].map((atom) => unitIn(row, atom.el))
      if (units.some((unit) => height(unit.getBoundingClientRect()) > limit)) return
      if (
        !both &&
        units.some(
          (unit, index) => textLines(collect(unit, [], true)) > 1 || followsOnBaseline(unit, (index === 0 ? a : b).el),
        )
      )
        return
      compared += 1
      const where = `${nameOf(row)}: ${labelOf(a)} and ${labelOf(b)}`
      const off = round(middle(b) - middle(a))
      if (both) {
        const top = round(b.top - a.top)
        const bottom = round(b.bottom - a.bottom)
        if (Math.abs(top) <= EDGE && Math.abs(bottom) <= EDGE) return
        const named = [a, b].flatMap((atom) => {
          const exception = excuse(atom)
          return exception ? [{ atom, exception }] : []
        })
        const grown = named.find(({ atom, exception }) => Math.abs(height(atom) - exception.height) > EDGE)
        if (named.length === 0)
          broken.add(
            `${where} are ${round(height(a))} and ${round(height(b))} high, top edge ${top}, bottom edge ${bottom}`,
          )
        else if (grown)
          broken.add(
            `${where}: ${labelOf(grown.atom)} is ${round(height(grown.atom))} high, its exception allows ${grown.exception.height}`,
          )
        else if (Math.abs(off) > EDGE) broken.add(`${where} differ in centre by ${off}`)
        else for (const { exception } of named) excused.add(exception.element)
      } else if (Math.abs(off) > CENTRE) {
        broken.add(`${where} differ in centre by ${off}`)
      }
    }

    function neighbours(atoms: Atom[], visit: (a: Atom, b: Atom) => void): void {
      for (const a of atoms) {
        const next = atoms
          .filter(
            (b) =>
              b !== a &&
              b.left >= a.right - 1.5 &&
              Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) >= Math.min(height(a), height(b)) * 0.4,
          )
          .sort((one, other) => one.left - other.left)[0]
        if (next) visit(a, next)
      }
    }

    for (const root of document.querySelectorAll(`body, ${LAYER}, .ui-richtext`)) {
      const atoms = collect(root, [], true)
      const controls = atoms.filter((atom) => atom.kind === 'control')
      neighbours(controls, compare)
      for (const under of controls.filter((control) => height(control) <= LINE)) {
        for (const over of controls) {
          if (
            over === under ||
            over.left < under.left ||
            over.right > under.right ||
            over.top < under.top ||
            over.bottom > under.bottom
          )
            continue
          const row = rowOf(over.el, under.el)
          if (!row || height(row.getBoundingClientRect()) > LINE) continue
          compared += 1
          const off = round(middle(over) - middle(under))
          if (Math.abs(off) > ON_TOP) broken.add(`${labelOf(over)} on ${labelOf(under)} differs in centre by ${off}`)
        }
      }
      neighbours(atoms, (a, b) => {
        if (a.kind === 'control' && b.kind === 'control') return
        if (a.kind === 'text' && b.kind === 'text') return
        const row = rowOf(a.el, b.el)
        if (
          row &&
          controls.some(
            (control) => row.contains(control.el) && Math.abs(middle(control) - middle(a)) < height(control) / 2,
          )
        )
          compare(a, b)
      })
      for (const control of controls) {
        if (!control.el.matches(CONTROL) || height(control) > LINE) continue
        const parts = collect(control.el, [], true)
        if (textLines(parts) > 1) continue
        for (const part of parts) {
          if (part.el.matches('.ui-badge') && getComputedStyle(part.el).position === 'absolute') continue
          const off = round(middle(part) - middleWithinBorders(control.el))
          if (part.kind !== 'control' && Math.abs(off) > CENTRE)
            broken.add(`inside ${labelOf(control)}: ${labelOf(part)} differs in centre by ${off}`)
        }
      }
    }
    for (const notice of document.querySelectorAll('.ui-alert')) {
      const parts = collect(notice, [], true)
      const icon = parts.find((part) => part.kind === 'mark' && part.el.matches('.ui-alert__icon'))
      const line = parts.filter((part) => part.kind === 'text').sort((one, other) => one.top - other.top)[0]
      if (!icon || !line) continue
      compared += 1
      if (Math.abs(middle(icon) - middle(line)) > CENTRE || icon.right > line.left)
        broken.add(
          `notice ${labelOf({ ...icon, el: notice })}: its icon is not on the first line of its text, centre off by ${round(middle(line) - middle(icon))}`,
        )
    }
    return { broken: [...broken], excused: [...excused], compared }
  }, exceptions)
}
