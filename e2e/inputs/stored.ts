import type { InputFieldName } from './kinds.ts'
import { INPUT_PROBES } from '@michaelthielemann/kestrel-contracts/testing/inputFields'
import type { Seed } from '../support/seed.ts'
import { PASTED_HTML } from './entries.ts'

const TEXTS = Object.fromEntries(
  INPUT_PROBES.flatMap(({ name, build }) => {
    const built = build({ id: name, source: '', kind: '', required: false, sample: 'Text' })
    return 'value' in built && typeof built.value === 'string' ? [[name, built.value]] : []
  }),
)
const DAY = Date.parse('2026-11-24T00:00:00+01:00')
const MOMENT = Date.parse('2026-11-24T09:30:15.250+01:00')

/** Values a website can hold in each field of the test site, by the name the report uses. Opening and saving must leave them as they are. */
export function storedValues(seed: Seed): Record<InputFieldName, Readonly<Record<string, unknown>>> {
  const toPage = { type: 'internal', collection: 'pages', id: seed.team }
  return {
    text: TEXTS,
    textLimit: TEXTS,
    lines: TEXTS,
    linesLimit: TEXTS,
    prose: {
      ...Object.fromEntries(
        Object.entries(PASTED_HTML).flatMap(([name, { formed }]) => (formed === undefined ? [] : [[name, formed]])),
      ),
      'an empty paragraph': '<p></p>',
      empty: '',
    },
    slug: { 'an address': 'text-1' },
    number: { 'a whole number': 7, zero: 0, 'a big number': 9_007_199_254_740_991 },
    decimal: { 'two decimals': 7.25, zero: 0 },
    percent: { 'in the range': 50 },
    active: { yes: true, no: false },
    moment: { 'with seconds': MOMENT, 'before 1970': -628_477_200_000 },
    day: { 'a day': DAY, 'a day with a time': MOMENT },
    zone: { 'a zone': 'Europe/Lisbon', 'a zone with another name': 'Asia/Kathmandu' },
    time: { 'a time': '09:30' },
    period: { 'with seconds': { from: MOMENT, to: MOMENT + 3_600_000 }, 'only the start': { from: MOMENT, to: null } },
    days: { 'two days': { from: DAY, to: DAY + 4 * 86_400_000 } },
    hours: { 'two times': { from: '09:00', to: '17:30' }, 'only the end': { from: null, to: '17:30' } },
    tone: { 'a choice': 'loud' },
    toneButtons: { 'a choice': 'loud' },
    tones: { 'two choices': ['mild', 'calm'], none: [] },
    tonesInOrder: { 'two choices': ['mild', 'calm'], none: [] },
    link: {
      'a web address': { type: 'external', url: 'https://a.test/x' },
      'a page with an anchor and a text': { ...toPage, hash: 'x', label: ' Text ' },
    },
    webLink: {
      'a text with outer spaces': { type: 'external', url: 'https://a.test/x', label: ' Text ' },
      'a path': { type: 'external', url: '/about' },
    },
    pageLink: { 'a page': toPage },
    mail: {
      'an address': { type: 'email', email: 'a@b.test' },
      'an umlaut domain': { type: 'email', email: 'a@b\u00FCcher.test' },
    },
    phone: { 'outer spaces': { type: 'tel', tel: ' 030 123 ' } },
    picture: { 'a picture': seed.fileFree },
    pictures: { 'two pictures': [seed.fileFreeToo, seed.fileFree], none: [] },
    page: { 'a page': seed.team },
    pages: { 'two pages': [seed.projects, seed.team], none: [] },
    data: { 'an object': { b: 1, a: [1, { c: null }] }, 'a text': '  a ', 'a number': 1.5, no: false },
    rows: { 'texts of an entry': [{ text: ' Text ' }, { text: '' }, {}], none: [] },
  }
}
