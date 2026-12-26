import { flushPromises, type DOMWrapper } from '@vue/test-utils'

/** Gives `control` the focus as the Tab key does, which a browser shows; it has to be in the document. */
export async function keyboardFocus({ element }: Pick<DOMWrapper<Element>, 'element'>): Promise<void> {
  const press = (type: string) => (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent(type, { key: 'Tab', bubbles: true }))
  press('keydown')
  if (element instanceof HTMLElement) element.focus()
  press('keyup')
  if (document.activeElement !== element) throw new Error('The element does not take the focus. Mount it with attachTo: document.body.')
  await flushPromises()
}
