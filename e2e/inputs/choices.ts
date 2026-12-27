import { isDeepStrictEqual } from 'node:util'
import type { Locator, Page } from '@playwright/test'
import { chooseOption } from '../support/select.ts'
import type { Seed } from '../support/seed.ts'
import { enterText } from './enter.ts'
import { linkSettingControl, type TextEntry } from './entries.ts'
import type { InputFieldName } from './kinds.ts'

interface Act {
  sent: unknown
  act(page: Page, field: Locator): Promise<void>
}

const chosen = (kind: string, acts: Readonly<Record<string, Act>>): TextEntry => ({
  kind,
  sample: Object.keys(acts)[0] ?? '',
  probes: Object.keys(acts)
    .slice(1)
    .map((name) => ({ name, build: () => ({ value: name }) })),
  read: (sent, name) => (isDeepStrictEqual(sent, acts[name]?.sent) ? name : JSON.stringify(sent)),
  async enter(page, field, name) {
    const act = acts[name]
    if (act === undefined) throw new Error(`${kind} knows no "${name}"`)
    await act.act(page, field)
  },
})

const NO = 0
const YES = 1
const press =
  (...places: number[]): Act['act'] =>
  async (_page, field) => {
    for (const place of places) await field.locator('.ui-btngroup__item').nth(place).click()
  }
const tick =
  (...values: string[]): Act['act'] =>
  async (_page, field) => {
    for (const value of values) await field.getByRole('checkbox', { name: value, exact: true }).click()
  }
const select =
  (...values: string[]): Act['act'] =>
  async (page, field) => {
    for (const value of values) await chooseOption(page, field.locator('.ui-select__field'), value)
  }
const search =
  (...texts: string[]): Act['act'] =>
  async (page, field) => {
    for (const text of texts) {
      await field.locator('.ui-combobox__trigger').click()
      await page.locator('.ui-combobox__search-input').fill(text)
      await page.getByRole('option', { name: text }).first().click()
      await page.keyboard.press('Escape')
    }
  }
/** Chooses the collection of a page link, then pages of the seed by their title. */
export const toPage =
  (...titles: string[]): Act['act'] =>
  async (page, field) => {
    await field.locator('.ui-link-internal .ui-select__field').click()
    await page.locator('[role="option"][data-key="pages"]').click()
    await search(...titles)(page, field)
  }
const pick =
  (...files: string[]): Act['act'] =>
  async (page, field) => {
    await field.locator('[data-test="media-library-open"]').click()
    const picker = page.getByRole('dialog')
    for (const file of files) await picker.locator(`[data-test="file-${file}"]`).click()
    await picker.locator('.media-pick-bar__buttons .ui-button--primary').click()
    await picker.waitFor({ state: 'hidden' })
  }
const together =
  (...acts: ReadonlyArray<Act['act']>): Act['act'] =>
  async (page, field) => {
    for (const act of acts) await act(page, field)
  }

const FROM = 0
const TO = 1
const clock =
  (time: string, end = FROM): Act['act'] =>
  async (page, field) => {
    await field.getByRole('textbox').nth(end).fill(time)
    await page.keyboard.press('Tab')
  }
const date =
  (digits: string, time?: string, end = FROM): Act['act'] =>
  async (page, field) => {
    await field.locator('.ui-datepicker').nth(end).getByRole('spinbutton').first().click()
    await page.keyboard.type(digits)
    if (time !== undefined) await clock(time, end)(page, field)
  }

const INTERNAL = 0
const EXTERNAL = 1
/** Makes a link of any type one to a web address. */
export const toWeb = together(press(EXTERNAL), async (_page, field) =>
  field.getByRole('textbox').fill('https://a.test/x'),
)

const linkText =
  (text: string): Act['act'] =>
  async (page, field) => {
    await enterText(page, await linkSettingControl(page, field, 'last'), 'typed', text)
  }
const phoneNumber =
  (digits: string): Act['act'] =>
  async (_page, field) =>
    field.getByRole('textbox').first().fill(digits)

/** The fields of the test site that are filled by choosing, with the records of the seed as targets. */
export function chosenEntries(seed: Seed): Partial<Record<InputFieldName, TextEntry>> {
  const berlin = (iso: string): number => Date.parse(iso)
  const page = (id: string): unknown => ({ type: 'internal', collection: 'pages', id })
  return {
    active: chosen('yes or no', {
      yes: { act: press(YES), sent: true },
      no: { act: press(NO), sent: false },
      'yes, then no': { act: press(YES, NO), sent: false },
      'yes twice': { act: press(YES, YES), sent: true },
    }),
    moment: chosen('date and time', {
      'a winter day': { act: date('24112026', '09:30'), sent: berlin('2026-11-24T09:30:00+01:00') },
      'a summer day': { act: date('01072026', '23:59'), sent: berlin('2026-07-01T23:59:00+02:00') },
      'a leap day': { act: date('29022028', '09:30'), sent: berlin('2028-02-29T09:30:00+01:00') },
      'the hour the clocks repeat': { act: date('25102026', '02:30'), sent: berlin('2026-10-25T02:30:00+02:00') },
      'before 1970': { act: date('01021950', '00:00'), sent: berlin('1950-02-01T00:00:00+01:00') },
    }),
    day: chosen('date', {
      'a winter day': { act: date('24112026'), sent: berlin('2026-11-24T00:00:00+01:00') },
      'a leap day': { act: date('29022028'), sent: berlin('2028-02-29T00:00:00+01:00') },
      'before 1970': { act: date('01021950'), sent: berlin('1950-02-01T00:00:00+01:00') },
    }),
    phone: chosen('text of a link', {
      'with an address': {
        act: together(phoneNumber('030 123'), linkText('Text')),
        sent: { type: 'tel', tel: '030 123', label: 'Text' },
      },
      'without an address': { act: linkText('Text'), sent: { type: 'tel', label: 'Text' } },
    }),
    zone: chosen('time zone', {
      'a zone': { act: search('Europe/Lisbon'), sent: 'Europe/Lisbon' },
      'another zone': { act: search('Europe/Lisbon', 'Asia/Tokyo'), sent: 'Asia/Tokyo' },
    }),
    period: chosen('period with times', {
      'both ends': {
        act: together(date('24112026', '09:30', FROM), date('28112026', '18:00', TO)),
        sent: { from: berlin('2026-11-24T09:30:00+01:00'), to: berlin('2026-11-28T18:00:00+01:00') },
      },
      'only the start': {
        act: date('24112026', '09:30', FROM),
        sent: { from: berlin('2026-11-24T09:30:00+01:00'), to: null },
      },
      'up to a leap day': {
        act: together(date('28022028', '09:30', FROM), date('29022028', '18:00', TO)),
        sent: { from: berlin('2028-02-28T09:30:00+01:00'), to: berlin('2028-02-29T18:00:00+01:00') },
      },
    }),
    days: chosen('period of days', {
      'both ends': {
        act: together(date('24112026', undefined, FROM), date('28112026', undefined, TO)),
        sent: { from: berlin('2026-11-24T00:00:00+01:00'), to: berlin('2026-11-28T23:59:59.999+01:00') },
      },
      'only the start': {
        act: date('24112026', undefined, FROM),
        sent: { from: berlin('2026-11-24T00:00:00+01:00'), to: null },
      },
      'up to a leap day': {
        act: together(date('28022028', undefined, FROM), date('29022028', undefined, TO)),
        sent: { from: berlin('2028-02-28T00:00:00+01:00'), to: berlin('2028-02-29T23:59:59.999+01:00') },
      },
    }),
    hours: chosen('period of hours', {
      'both ends': { act: together(clock('09:00', FROM), clock('17:30', TO)), sent: { from: '09:00', to: '17:30' } },
      'only the end': { act: clock('17:30', TO), sent: { from: null, to: '17:30' } },
    }),
    tone: chosen('choice from a list', {
      'one choice': { act: select('loud'), sent: 'loud' },
      'another choice': { act: select('loud', 'mild'), sent: 'mild' },
    }),
    toneButtons: chosen('choice from buttons', {
      'one choice': { act: press(1), sent: 'loud' },
      'another choice': { act: press(1, 2), sent: 'mild' },
    }),
    tones: chosen('several choices', {
      'one choice': { act: tick('loud'), sent: ['loud'] },
      'two choices': { act: tick('mild', 'calm'), sent: ['mild', 'calm'] },
      'a choice taken back': { act: tick('mild', 'calm', 'mild'), sent: ['calm'] },
    }),
    tonesInOrder: chosen('several choices in an order', {
      'one choice': { act: select('loud'), sent: ['loud'] },
      'two choices': { act: select('mild', 'calm'), sent: ['mild', 'calm'] },
    }),
    link: chosen('link of any type', {
      'a web address': { act: toWeb, sent: { type: 'external', url: 'https://a.test/x' } },
      'a page': { act: together(press(INTERNAL), toPage('Team')), sent: page(seed.team) },
    }),
    pageLink: chosen('link to a page', {
      'a page': { act: toPage('Team'), sent: page(seed.team) },
      'another page': { act: toPage('Team', 'Projekte'), sent: page(seed.projects) },
    }),
    picture: chosen('picture', {
      'a picture': { act: pick(seed.fileFree), sent: seed.fileFree },
      'another picture': { act: pick(seed.fileFreeToo), sent: seed.fileFreeToo },
    }),
    pictures: chosen('several pictures', {
      'a picture': { act: pick(seed.fileFree), sent: [seed.fileFree] },
      'two pictures': { act: pick(seed.fileFreeToo, seed.fileFree), sent: [seed.fileFreeToo, seed.fileFree] },
    }),
    page: chosen('page', {
      'a page': { act: search('Team'), sent: seed.team },
      'another page': { act: search('Team', 'Projekte'), sent: seed.projects },
    }),
    pages: chosen('several pages', {
      'a page': { act: search('Team'), sent: [seed.team] },
      'two pages': { act: search('Projekte', 'Team'), sent: [seed.projects, seed.team] },
    }),
  }
}
