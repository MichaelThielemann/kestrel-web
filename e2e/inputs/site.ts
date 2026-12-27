import type { Locator, Page } from '@playwright/test'
import { idOf, type Api, type Json } from '../support/api.ts'
import type { InputPlace } from './kinds.ts'

/** The type of the block that has every field of `INPUT_FIELDS`, and the name of the collection that has them. */
export const INPUTS = 'inputs'

/** Creates a page with one block of the test site per entry of `blocks`: its fields by name, `rows` included. The blocks have the ids `b0`, `b1` and so on. */
export async function createBlocks(api: Api, slug: string, blocks: readonly Json[]): Promise<string> {
  return idOf(
    await api.call('POST', '/pages', {
      locale: 'de',
      slug,
      title: slug,
      status: 'draft',
      body: blocks.map((props, index) => ({ id: `b${index}`, type: INPUTS, props })),
    }),
  )
}

/** Opens a page of {@link createBlocks} in the editor with the fields of one block. */
export async function openBlock(page: Page, id: string, block = 'b0'): Promise<void> {
  await page.goto(`/admin/pages/${id}?locale=de`)
  await chooseBlock(page, block)
}

/** Shows the fields of one block of the open page. */
export async function chooseBlock(page: Page, block: string): Promise<void> {
  await page.locator(`[data-block-id="${block}"] .block-tree__node-label`).click()
  await inputField(page, 'block', 'text', block).waitFor()
}

/** A field of the test site in the open editor, of the block or of its first row, or of the open entry of the collection. */
export function inputField(page: Page, place: InputPlace, name: string, block = 'b0'): Locator {
  const field = `[data-field-key="${name}"]`
  if (place === 'collection') return page.locator(`${field}:not(.ui-repeater__row *)`)
  const panel = `[data-history-panel="${block}"]`
  return page
    .locator(
      place === 'block'
        ? `${panel} ${field}:not(.ui-repeater__row *)`
        : `${panel} .ui-repeater__row ${field}:not(.ui-repeater__row .ui-repeater__row *)`,
    )
    .first()
}
