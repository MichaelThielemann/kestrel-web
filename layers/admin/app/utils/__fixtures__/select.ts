import { expect, vi } from 'vitest'
import { nextTick } from 'vue'

const listbox = () => document.body.querySelector('[role="listbox"]')
export const optionElements = () => [...document.body.querySelectorAll<HTMLElement>('[role="option"]')]

async function key(target: Element | null, name: string) {
  target?.dispatchEvent(new KeyboardEvent('keydown', { key: name, code: name === ' ' ? 'Space' : name, bubbles: true, cancelable: true }))
  await nextTick()
}

/** Opens the list of a select field like a keyboard user does and waits until an option holds the focus. */
export async function openSelect(trigger: Element): Promise<void> {
  await key(trigger, 'ArrowDown')
  await vi.waitFor(() => expect(optionElements().some((el) => el === document.activeElement)).toBe(true))
}

export async function closeSelect(): Promise<void> {
  await key(document.activeElement, 'Escape')
  await vi.waitFor(() => expect(listbox()).toBeNull())
}

/** The labels a select field offers, read from its open list. */
export async function selectOptionLabels(trigger: Element): Promise<string[]> {
  await openSelect(trigger)
  const labels = optionElements().map((el) => el.textContent?.trim() ?? '')
  await closeSelect()
  return labels
}

/** Chooses the option with this label the way a keyboard user does: move onto it, press Enter. */
export async function chooseOption(trigger: Element, label: string): Promise<void> {
  await openSelect(trigger)
  const find = () => optionElements().find((el) => el.textContent?.trim() === label)
  await vi.waitFor(() => expect(find(), `no option "${label}"`).toBeDefined())
  const target = find()
  if (!target) throw new Error(`no option "${label}"`)
  target.focus()
  await key(target, 'Enter')
  await vi.waitFor(() => expect(listbox()).toBeNull())
}
