import type { Page } from '@playwright/test'

/** What an application puts on the clipboard: plain text, HTML or both. */
export interface Copied {
  text?: string
  html?: string
}

/** Copies `value` with the keyboard, so that the next paste takes it from the browser's clipboard unchanged. */
export async function copyToClipboard(page: Page, value: Copied): Promise<void> {
  await page.evaluate((copied) => {
    document.addEventListener(
      'copy',
      (event) => {
        if (copied.text !== undefined) event.clipboardData?.setData('text/plain', copied.text)
        if (copied.html !== undefined) event.clipboardData?.setData('text/html', copied.html)
        event.preventDefault()
        event.stopImmediatePropagation()
      },
      { once: true, capture: true },
    )
  }, value)
  await page.keyboard.press('Control+c')
}

/** Copies `value` and pastes it where the focus is. */
export async function paste(page: Page, value: Copied): Promise<void> {
  await copyToClipboard(page, value)
  await page.keyboard.press('Control+v')
}
