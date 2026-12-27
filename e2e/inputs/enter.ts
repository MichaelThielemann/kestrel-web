import type { Locator, Page } from '@playwright/test'

/** How a value gets into a field: key by key, from the clipboard as plain text, from the clipboard as HTML, or by choosing with the field's own controls. */
export type InputWay = 'typed' | 'pasted' | 'pasted as HTML' | 'chosen'

type PasteWindow = Window & { kestrelClip?: Record<string, string> }

const LINE_BREAK = /\r\n|\r|\n/
const UNPAIRED_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/
const NO_KEY = /(?!\n)\p{Cc}/u

/** Whether keys can enter the text. Tab leaves the field, Enter starts a line only where the field has more than one. */
export function hasKeys(text: string, multiline: boolean): boolean {
  return !NO_KEY.test(text) && (multiline || !text.includes('\n'))
}

/** Lets {@link enterText} put a text or HTML on the clipboard through the browser's own copy. Call it before the page is opened. */
export async function allowPaste(page: Page): Promise<void> {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.addInitScript(() => {
    const target: PasteWindow = window
    document.addEventListener(
      'copy',
      (event) => {
        if (target.kestrelClip === undefined) return
        for (const [type, data] of Object.entries(target.kestrelClip)) event.clipboardData?.setData(type, data)
        target.kestrelClip = undefined
        event.preventDefault()
        event.stopImmediatePropagation()
      },
      true,
    )
  })
}

/** Empties a text field or rich text editor and leaves the cursor in it. */
export async function clearText(page: Page, control: Locator): Promise<void> {
  await control.focus()
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Backspace')
}

/** Empties the field and enters `text`. JSON carries it into the page, since the test's own transport replaces an unpaired surrogate. */
export async function enterText(page: Page, control: Locator, way: InputWay, text: string): Promise<void> {
  await clearText(page, control)
  if (way === 'typed') {
    if (UNPAIRED_SURROGATE.test(text))
      await page.evaluate(
        (json) => void document.execCommand('insertText', false, String(JSON.parse(json))),
        JSON.stringify(text),
      )
    else
      for (const [index, line] of text.split(LINE_BREAK).entries()) {
        if (index > 0) await page.keyboard.press('Enter')
        await page.keyboard.type(line)
      }
    return
  }
  const clip = way === 'pasted' ? { 'text/plain': text } : { 'text/html': text, 'text/plain': 'no HTML' }
  await page.evaluate(
    (held) => {
      const target: PasteWindow = window
      const parsed: unknown = JSON.parse(held.json)
      target.kestrelClip = Object.fromEntries(Object.entries(parsed ?? {}).map(([type, data]) => [type, String(data)]))
    },
    { json: JSON.stringify(clip) },
  )
  await page.keyboard.press('Control+c')
  await page.keyboard.press('Control+v')
}

/** Leaves the control and waits until the page shows what it made of the entry. */
export function leave(control: Locator): Promise<void> {
  return control.evaluate(async (element) => {
    if (element instanceof HTMLElement) element.blur()
    for (let frames = 0; frames < 2; frames++) await new Promise((shown) => requestAnimationFrame(shown))
  })
}

/** Whether the field of the control says in a note what was done with the entry. */
export function saysSo(control: Locator): Promise<boolean> {
  return control.evaluate(
    (element) =>
      (element.closest('[data-field-key]') ?? element.closest('.ui-field'))?.querySelector('[id$="-note"]') != null,
  )
}

/** What the control holds: the text of a field, the HTML of a rich text editor. */
export async function shownIn(control: Locator): Promise<string> {
  const json = await control.evaluate((element) => {
    if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement)
      return JSON.stringify(element.value)
    const copy = document.createElement('div')
    copy.append(...[...element.childNodes].map((node) => node.cloneNode(true)))
    for (const filler of copy.querySelectorAll('.ProseMirror-trailingBreak')) filler.remove()
    for (const fixed of copy.querySelectorAll('[contenteditable]')) fixed.removeAttribute('contenteditable')
    return JSON.stringify(copy.innerHTML === '<p></p>' ? '' : copy.innerHTML)
  })
  return String(JSON.parse(json))
}
