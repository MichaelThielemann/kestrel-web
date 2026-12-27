import type { Page } from '@playwright/test'

/** The controls of the first page head, as the document lists them and as they are shown, row by row. */
export async function seenOutOfOrder(page: Page): Promise<{ document: string[]; shown: string[] }> {
  return page
    .locator('main header.admin-bar')
    .first()
    .evaluate((bar) => {
      const controls = Array.from(bar.querySelectorAll<HTMLElement>('a[href], button, input'))
        .filter(
          (element) =>
            !element.closest("[inert], [aria-hidden='true']") &&
            element.getBoundingClientRect().width > 1 &&
            getComputedStyle(element).visibility !== 'hidden',
        )
        .map((element, index) => {
          const box = element.getBoundingClientRect()
          return {
            name: `${index} ${element.getAttribute('aria-label') ?? element.textContent?.trim() ?? element.className}`,
            left: box.left,
            middle: box.top + box.height / 2,
          }
        })
      const rows: number[] = []
      for (const { middle } of [...controls].sort((a, b) => a.middle - b.middle))
        if (rows.length === 0 || middle - (rows.at(-1) ?? 0) > 14) rows.push(middle)
      const row = (middle: number): number => rows.filter((start) => middle >= start).length
      const shown = [...controls].sort((a, b) => row(a.middle) - row(b.middle) || a.left - b.left)
      return { document: controls.map((control) => control.name), shown: shown.map((control) => control.name) }
    })
}
