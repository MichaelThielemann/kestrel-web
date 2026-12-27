import { compareInputFields, type InputObservation } from '@michaelthielemann/kestrel-contracts/testing/inputFields'
import { observationsOf, recordAt, runInBlocks, runInCollection, TextRun } from '../../inputs/batch.ts'
import { chosenEntries, toPage, toWeb } from '../../inputs/choices.ts'
import { allowPaste, enterText } from '../../inputs/enter.ts'
import { HTML_ENTRY, linkSettings, ROW_TEXT, TEXT_ENTRIES } from '../../inputs/entries.ts'
import {
  INPUT_FIELDS,
  INPUT_PLACES,
  keysOf,
  TYPES_NO_SITE_DECLARES,
  type InputDeclaration,
  type InputPlace,
} from '../../inputs/kinds.ts'
import { FIELD_DIFFERENCES } from '../../inputs/known-differences.ts'
import { gapsOf, reportInputs } from '../../inputs/report.ts'
import { keepStored, typeAndDelete } from '../../inputs/round-trip.ts'
import { storedValues } from '../../inputs/stored.ts'
import { WriteTap } from '../../inputs/tap.ts'
import { idOf } from '../../support/api.ts'
import { SAVE_BUTTON } from '../../support/editor.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import type { Seed } from '../../support/seed.ts'

test.use({ storageState: ADMIN_STATE })
test.describe.configure({ mode: 'serial', timeout: 1_800_000 })

const observations: InputObservation[] = []
const declared: Readonly<Record<string, InputDeclaration>> = INPUT_FIELDS

const runsIn = (place: InputPlace, seed: Seed): TextRun[] => {
  const typedAndPasted = ['typed', 'pasted'] as const
  return [
    ...Object.entries(chosenEntries(seed)).map(([name, entry]) => new TextRun(place, name, entry, 'chosen')),
    ...Object.entries(TEXT_ENTRIES).flatMap(([name, entry]) =>
      typedAndPasted.map((way) => new TextRun(place, name, entry, way)),
    ),
    ...linkSettings(toWeb, toPage('Team')).flatMap(({ name, part, entry }) =>
      typedAndPasted.map((way) => new TextRun(place, name, entry, way, part)),
    ),
    ...(place === 'collection' ? typedAndPasted.map((way) => new TextRun(place, 'rows', ROW_TEXT, way, 'text')) : []),
    new TextRun(place, 'prose', HTML_ENTRY, 'pasted as HTML'),
  ].filter(({ name }) => declared[name]?.missingIn?.[place] === undefined)
}

test.beforeEach(({ page }) => allowPaste(page))

test('every kind of field is entered in every place that has it', ({ seed }) => {
  for (const place of INPUT_PLACES) {
    const kinds = keysOf(INPUT_FIELDS).filter(
      (name) => (name !== 'rows' || place === 'collection') && declared[name]?.missingIn?.[place] === undefined,
    )
    expect([...new Set(runsIn(place, seed).map(({ name }) => name))].sort(), place).toEqual(kinds.sort())
  }
})

test('inputs in blocks and rows reach the request', async ({ page, adminApi, seed }) => {
  const runs = [...runsIn('block', seed), ...runsIn('row', seed)]
  await runInBlocks(page, adminApi, new WriteTap(page), 'inputs-blocks', runs)
  observations.push(...(await observationsOf(runs)))
})

test('inputs in a collection reach the request', async ({ page, adminApi, seed }) => {
  const runs = runsIn('collection', seed)
  await runInCollection(page, adminApi, new WriteTap(page), 'inputs-entry', runs)
  observations.push(...(await observationsOf(runs)))
})

test('stored values stay as they are when another field is saved', async ({ page, adminApi, seed }) => {
  observations.push(...(await keepStored(page, adminApi, new WriteTap(page), storedValues(seed))))
})

test('a text that is typed and deleted again leaves what was stored', async ({ page, adminApi }) => {
  observations.push(...(await typeAndDelete(page, adminApi, new WriteTap(page))))
})

test('a field that drops spaces without a word is found', async ({ page, adminApi }) => {
  const run = new TextRun(
    'block',
    'text',
    { ...TEXT_ENTRIES.text, probes: TEXT_ENTRIES.text.probes.filter(({ name }) => name === 'outer spaces') },
    'typed',
  )
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'inputs-trimmed',
      title: 'inputs-trimmed',
      status: 'draft',
      body: run.texts.map((_, index) => ({ id: `b${index}`, type: 'trimmed', props: {} })),
    }),
  )
  await page.goto(`/admin/pages/${id}?locale=de`)
  for (const [index, text] of run.texts.entries()) {
    await page.locator(`[data-block-id="b${index}"] .block-tree__node-label`).click()
    await enterText(page, page.locator(`[data-history-panel="b${index}"] [data-field-key="text"] input`), 'typed', text)
  }
  const write = await new WriteTap(page).next(() => page.locator(SAVE_BUTTON).click())
  for (const [index, text] of run.texts.entries())
    run.sent(text, recordAt(recordAt(recordAt(recordAt(write?.body, 'body'), index), 'props'), 'text'), text)
  const findings = compareInputFields(await observationsOf([run]))
  expect(findings.map(({ problem }) => problem)).toContain('unexpected')
  expect(findings.map(({ message }) => message).join('\n')).toContain('changed: trimmed')
})

test('every other outcome is a known difference', () => {
  reportInputs('fields', observations, FIELD_DIFFERENCES, [
    {
      reason: 'the rows of a block and the text field of the entry stand for it',
      items: ['typing and deleting a text in a row of a collection entry'],
    },
    ...gapsOf(Object.entries(TYPES_NO_SITE_DECLARES)),
  ])
})
