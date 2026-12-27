import { isDeepStrictEqual } from 'node:util'
import type { Page } from '@playwright/test'
import {
  MISSING,
  probeInputField,
  type InputField,
  type InputObservation,
  type InputProbe,
} from '@michaelthielemann/kestrel-contracts/testing/inputFields'
import { idOf, isRecord, type Api, type Json } from '../support/api.ts'
import { SAVE_BUTTON } from '../support/editor.ts'
import { ERROR_MARK, invalidIn, recordAt, saveValid } from './batch.ts'
import { clearText, enterText } from './enter.ts'
import { TEXT_ENTRIES } from './entries.ts'
import { INPUT_FIELDS, INPUT_PLACES, keysOf, type InputFieldName, type InputPlace } from './kinds.ts'
import { chooseBlock, createBlocks, inputField, INPUTS, openBlock } from './site.ts'
import type { WriteTap } from './tap.ts'

type Cases = Readonly<Record<string, unknown>>

type SentOrUnchanged = Map<string, unknown>
const heldKey = (place: InputPlace, name: string, probe: string): string => `${place} ${name} ${probe}`

interface RoundTrip {
  slug: string
  fields: ReadonlyArray<readonly [name: InputFieldName, cases: Cases]>
  act(page: Page, place: InputPlace, index: number, block?: string): Promise<void>
  changesUncomparedField?: true
}

const caseAt = (cases: Cases, index: number): readonly [string, unknown] | undefined => Object.entries(cases)[index]

function valuesAt(fields: RoundTrip['fields'], index: number, place: InputPlace): Json {
  return Object.fromEntries(
    fields.flatMap(([name, cases]) => {
      const found = caseAt(cases, index)
      return found === undefined || found[1] === MISSING || !canHold(place, name, index) ? [] : [[name, found[1]]]
    }),
  )
}

const canHold = (place: InputPlace, name: InputFieldName, index: number): boolean =>
  place === 'collection' ? name !== 'pages' && (name !== 'slug' || index === 0) : name !== 'rows'

async function mustBeUnchanged(page: Page, where: string): Promise<void> {
  if (await page.locator(SAVE_BUTTON).isEnabled())
    throw new Error(`${where} counts as changed although it was only opened`)
}

async function runRoundTrip(page: Page, api: Api, tap: WriteTap, trip: RoundTrip): Promise<SentOrUnchanged> {
  const { slug, fields, act } = trip
  const held: SentOrUnchanged = new Map()
  const count = Math.max(...fields.map(([, cases]) => Object.keys(cases).length))
  const keep = (place: InputPlace, index: number, sent: unknown, stored: unknown): void => {
    for (const [name, cases] of fields) {
      const found = caseAt(cases, index)
      if (found === undefined || !canHold(place, name, index)) continue
      const after =
        isRecord(sent) && name in sent ? sent[name] : place === 'collection' ? recordAt(stored, name) : MISSING
      const before = isRecord(stored) && name in stored ? stored[name] : MISSING
      held.set(heldKey(place, name, found[0]), isDeepStrictEqual(after, before) ? found[1] : after)
    }
  }

  const id = await createBlocks(
    api,
    slug,
    Array.from({ length: count }, (_, index) => ({
      ...valuesAt(fields, index, 'block'),
      rows: [valuesAt(fields, index, 'row')],
    })),
  )
  const storedBlocks = recordAt(await api.call('GET', `/admin/pages/${id}?locale=de`), 'body')
  await openBlock(page, id)
  if (trip.changesUncomparedField) {
    for (let index = 0; index < count; index++) {
      await chooseBlock(page, `b${index}`)
      await mustBeUnchanged(page, `block b${index}`)
    }
  }
  for (let index = 0; index < count; index++) {
    await chooseBlock(page, `b${index}`)
    for (const place of ['block', 'row'] as const) await act(page, place, index, `b${index}`)
  }
  const { body } = await saveValid(page, tap, page.locator('.block-tree__node--error'), async (marks) => {
    const refused: string[] = []
    for (const node of await marks.all()) {
      const block = await node.evaluate(
        (element) => element.closest('[data-block-id]')?.getAttribute('data-block-id') ?? '?',
      )
      await chooseBlock(page, block)
      refused.push(`${block}: ${(await invalidIn(page, block)).join(', ')}`)
    }
    throw new Error(`stored values are refused: ${refused.join('; ')}`)
  })
  for (let index = 0; index < count; index++) {
    const [sent, stored] = [recordAt(body, 'body'), storedBlocks].map((blocks) =>
      recordAt(recordAt(blocks, index), 'props'),
    )
    keep('block', index, sent, stored)
    keep('row', index, recordAt(recordAt(sent, 'rows'), 0), recordAt(recordAt(stored, 'rows'), 0))
  }

  for (let index = 0; index < count; index++) {
    const entry = idOf(
      await api.call('POST', `/${INPUTS}`, { slug: `${slug}-${index}`, ...valuesAt(fields, index, 'collection') }),
    )
    const stored = await api.call('GET', `/admin/${INPUTS}/${entry}`)
    await page.goto(`/admin/${INPUTS}/${entry}`)
    await inputField(page, 'collection', 'text').waitFor()
    if (trip.changesUncomparedField) await mustBeUnchanged(page, `entry ${index}`)
    await act(page, 'collection', index)
    const changed = await page.locator(SAVE_BUTTON).isEnabled()
    if (!changed && trip.changesUncomparedField)
      throw new Error(`entry ${index} counts as unchanged although a field was changed`)
    keep(
      'collection',
      index,
      changed
        ? (
            await saveValid(page, tap, page.locator('main').locator(ERROR_MARK), async () => {
              throw new Error(`stored values are refused: entry ${index}: ${(await invalidIn(page)).join(', ')}`)
            })
          ).body
        : {},
      stored,
    )
  }
  return held
}

const asProbes = (names: readonly string[]): InputProbe[] =>
  names.map((name) => ({ name, build: () => ({ value: name }) }))

async function observe(
  fields: RoundTrip['fields'],
  held: SentOrUnchanged,
  what: string,
  expected: (name: InputFieldName, probe: string) => unknown,
): Promise<InputObservation[]> {
  const observations: InputObservation[] = []
  for (const place of INPUT_PLACES) {
    for (const [name, cases] of fields) {
      const names = Object.keys(cases).filter((_, index) => canHold(place, name, index))
      if (names.length === 0) continue
      const field: InputField = {
        id: `${place} ${name}, ${what}`,
        source: place,
        kind: `${name}, ${what}`,
        required: false,
        sample: 'opened',
        expected: ({ name: probe }) => ({ value: expected(name, probe) }),
      }
      const probes = asProbes(names).map((probe) => ({ ...probe, build: () => ({ value: cases[probe.name] }) }))
      let next = -1
      observations.push(
        ...(await probeInputField(
          field,
          () => {
            const probe = names[next++]
            return Promise.resolve(
              probe === undefined ? { value: 'opened' } : { value: held.get(heldKey(place, name, probe)) },
            )
          },
          { probes },
        )),
      )
    }
  }
  return observations
}

/** Opens stored values, changes another field and saves: every value must stay as the server gave it out, which can be another spelling than the one that was stored, such as of HTML. */
export async function keepStored(
  page: Page,
  api: Api,
  tap: WriteTap,
  stored: Readonly<Record<string, Cases>>,
): Promise<InputObservation[]> {
  const observations: InputObservation[] = []
  const names = keysOf(INPUT_FIELDS).filter((name) => name in stored)
  for (const [slug, own, change] of [
    ['inputs-stored', names.filter((name) => name !== 'active'), 'active'],
    ['inputs-stored-active', ['active'], 'toneButtons'],
  ] as const) {
    const fields = own.map((name): readonly [InputFieldName, Cases] => [
      name,
      { ...stored[name], null: null, missing: MISSING },
    ])
    const held = await runRoundTrip(page, api, tap, {
      slug,
      fields,
      changesUncomparedField: true,
      act: (at, place, _index, block) =>
        inputField(at, place, change, block).locator('.ui-btngroup__item').last().click(),
    })
    observations.push(
      ...(await observe(fields, held, 'stored', (name, probe) => fields.find(([other]) => other === name)?.[1][probe])),
    )
  }
  return observations
}

const FILLED: Readonly<Record<keyof typeof TEXT_ENTRIES, unknown>> = {
  text: 'Text',
  textLimit: 'Text',
  lines: 'Text',
  linesLimit: 'Text',
  prose: '<p>Text</p>',
  slug: 'text',
  number: 7,
  decimal: 7,
  percent: 7,
  time: '09:30',
  webLink: { type: 'external', url: 'https://a.test/x' },
  mail: { type: 'email', email: 'a@b.test' },
  phone: { type: 'tel', tel: '030 123' },
  data: { a: 1 },
}
const HOLDS_TEXT = new Set<InputFieldName>(['text', 'textLimit', 'lines', 'linesLimit', 'prose'])

/** Types a text and deletes it again, from every state a field can be stored in: a field that held nothing must hold nothing afterwards. */
export async function typeAndDelete(page: Page, api: Api, tap: WriteTap): Promise<InputObservation[]> {
  const names = keysOf(TEXT_ENTRIES)
  const fields = names.map(
    (name): readonly [keyof typeof TEXT_ENTRIES, Cases] =>
      [
        name,
        { missing: MISSING, null: null, filled: FILLED[name], ...(HOLDS_TEXT.has(name) ? { empty: '' } : {}) },
      ] as const,
  )
  const held = await runRoundTrip(page, api, tap, {
    slug: 'inputs-deleted',
    fields,
    async act(at, place, index, block) {
      for (const [name, cases] of fields) {
        if (caseAt(cases, index) === undefined || !canHold(place, name, index)) continue
        const control = inputField(at, place, name, block)
          .locator('input:not([type=hidden]):visible, textarea:visible, .ProseMirror')
          .first()
        await enterText(at, control, 'typed', TEXT_ENTRIES[name].sample)
        await clearText(at, control)
        await at.keyboard.press('Tab')
      }
    },
  })
  return observe(fields, held, 'typed and deleted', (name, probe) =>
    probe === 'filled' ? null : fields.find(([other]) => other === name)?.[1][probe],
  )
}
