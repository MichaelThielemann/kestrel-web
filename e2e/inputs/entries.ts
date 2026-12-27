import type { Locator, Page } from '@playwright/test'
import { isRecord } from '../support/api.ts'
import {
  INPUT_PROBES,
  type InputField,
  type InputProbe,
} from '@michaelthielemann/kestrel-contracts/testing/inputFields'
import { hasKeys, type InputWay } from './enter.ts'
import type { InputFieldName } from './kinds.ts'

/** What a field that is filled with text takes, and what a request holds for a text entered there. */
export interface TextEntry {
  /** What the report calls it. */
  kind: string
  sample: string
  probes: readonly InputProbe[]
  maxLength?: number
  multiline?: boolean
  /** The probes whose text is no value of the field, so the form must refuse it. */
  refuses?: readonly string[]
  /** What the field says once it is left, by the name of the probe: a text it takes and points out. */
  hints?: Readonly<Record<string, RegExp>>
  /** The sent value as the text it stands for: the entered text when the value is exactly what that text means, otherwise the value itself. */
  read(sent: unknown, entered: string, way: InputWay): unknown
  /** The same for what the control itself holds, where that is not the entered text. */
  readShown?(shown: string, entered: string, way: InputWay): string
  /** The form in which the server stores a text. A field that sends another text than the entered one has to say so. */
  stores?(entered: string): string
  /** The admin's own code changes the text while it is entered, so the control does not show what the browser delivered. */
  rewrites?: true
  /** Opens a text control the field shows only on demand. */
  control?(page: Page, field: Locator): Promise<Locator>
  /** Fills a field that has no text control; the texts are then the names of what it does. */
  enter?(page: Page, field: Locator, text: string): Promise<void>
}

const NO_ENTRY = new Set(['missing', 'null', 'number', 'boolean', 'array', 'object'])
const TEXT_PROBES = INPUT_PROBES.filter(({ name }) => !NO_ENTRY.has(name))
const BLANK_PROBES = TEXT_PROBES.filter(({ name }) => name === 'empty' || name === 'spaces' || name === 'outer spaces')

const around = (name: string, make: (sample: string) => string): InputProbe => ({
  name,
  build: ({ sample }) => ({ value: make(String(sample)) }),
})
const texts = (byName: Readonly<Record<string, string>>): InputProbe[] =>
  Object.entries(byName).map(([name, value]) => ({ name, build: () => ({ value }) }))

const CLIPBOARD_PROBES: readonly InputProbe[] = [
  around('inner spaces', (sample) => `${sample}  ${sample}`),
  around('outer no-break spaces', (sample) => `\u00A0${sample}\u00A0`),
  around('CR', (sample) => `${sample}\r${sample}`),
  around('blank lines', (sample) => `${sample}\n\n\n${sample}`),
  around('U+000B', (sample) => `${sample}\u000B${sample}`),
  around('U+007F', (sample) => `${sample}\u007F${sample}`),
  around('U+0085', (sample) => `${sample}\u0085${sample}`),
  around('U+2028', (sample) => `${sample}\u2028${sample}`),
  around('U+FEFF', (sample) => `\uFEFF${sample}`),
]

const asEntered = (sent: unknown): unknown => sent
const text = (kind: string, more: Partial<TextEntry> = {}): TextEntry => ({
  kind,
  sample: 'Text',
  probes: [...TEXT_PROBES, ...CLIPBOARD_PROBES],
  read: asEntered,
  ...more,
})

const NUMBERS: Readonly<Record<string, { text: string; value?: number }>> = {
  'decimal comma': { text: '7,5', value: 7.5 },
  'decimal point': { text: '7.5', value: 7.5 },
  exponent: { text: '1e3', value: 1000 },
  'leading zeros': { text: '007', value: 7 },
  'minus sign': { text: '-1', value: -1 },
  'over 100': { text: '101', value: 101 },
  'thousands separator': { text: '1.234,5', value: 1234.5 },
  '20 digits': { text: '12345678901234567890' },
  'unfinished exponent': { text: '12e' },
  letters: { text: 'abc' },
}

const meantBy = (entered: string): number | undefined => {
  const known = Object.values(NUMBERS).find((number) => number.text === entered)
  return known === undefined ? Number(entered) : known.value
}

function numberEntry(kind: string, takes: (value: number) => boolean): TextEntry {
  return {
    kind,
    sample: '7',
    probes: [
      ...BLANK_PROBES,
      ...texts(Object.fromEntries(Object.entries(NUMBERS).map(([name, number]) => [name, number.text]))),
    ],
    refuses: Object.entries(NUMBERS).flatMap(([name, { value }]) =>
      value !== undefined && takes(value) ? [] : [name],
    ),
    read: (sent, entered) =>
      sent === null
        ? ''
        : sent === meantBy(entered)
          ? entered
          : typeof sent === 'number'
            ? String(sent)
            : JSON.stringify(sent),
    readShown: (shown, entered) => (shown !== '' && Number(shown) === meantBy(entered) ? entered : shown),
  }
}

function linkEntry(
  kind: string,
  type: string,
  member: string,
  sample: string,
  more: Readonly<Record<string, string>>,
  refuses: readonly string[],
): TextEntry {
  return {
    kind,
    sample,
    probes: [...TEXT_PROBES, ...CLIPBOARD_PROBES, ...texts(more)],
    refuses,
    read(sent) {
      if (sent === null) return ''
      if (!isRecord(sent)) return JSON.stringify(sent)
      const { type: heldType, [member]: address, ...rest } = sent
      return heldType === type && Object.keys(rest).length === 0 ? address : sent
    },
  }
}

const withoutSpaces = (json: string): string => json.replace(/("(?:[^"\\]|\\.)*")|\s+/g, '$1')

const escaped = (line: string): string =>
  line.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('\u00A0', '&nbsp;')
const paragraphs = (plain: string): string =>
  plain === ''
    ? ''
    : plain
        .split(/\r\n|\r|\n/)
        .map((line) => `<p>${escaped(line)}</p>`)
        .join('')

const TYPED_FORMATS: Readonly<Record<string, { text: string; html: string }>> = {
  'heading sign': { text: '# Text', html: '<h1>Text</h1>' },
  'list sign': { text: '- Text', html: '<ul><li><p>Text</p></li></ul>' },
  'numbered list sign': { text: '1. Text', html: '<ol><li><p>Text</p></li></ol>' },
  'quote sign': { text: '> Text', html: '<blockquote><p>Text</p></blockquote>' },
  'code block sign': { text: '``` Text', html: '<pre><code>Text</code></pre>' },
  'rule sign': { text: '---', html: '<hr><p></p>' },
  'bold signs': { text: '**Text** a', html: '<p><strong>Text</strong> a</p>' },
  'italic signs': { text: '*Text* a', html: '<p><em>Text</em> a</p>' },
  'strike signs': { text: '~~Text~~ a', html: '<p><s>Text</s> a</p>' },
  'code signs': { text: '`Text` a', html: '<p><code>Text</code> a</p>' },
  'web address': { text: 'https://a.test/x a', html: '<p><a href="https://a.test/x">https://a.test/x</a> a</p>' },
}

const RICH_TEXT_PROBES = [
  ...TEXT_PROBES,
  ...CLIPBOARD_PROBES,
  around('line breaks at the end', (sample) => `${sample}\n\n`),
  ...texts(Object.fromEntries(Object.entries(TYPED_FORMATS).map(([name, format]) => [name, format.text]))),
]

/** HTML from the clipboard, with the HTML the editor forms from it: `formed` where nothing an editor could see is lost, `left` where the field has to say what it leaves out. */
export const PASTED_HTML: Readonly<Record<string, { html: string; formed?: string; left?: string }>> = {
  paragraphs: { html: '<p>Text</p><p>a</p>', formed: '<p>Text</p><p>a</p>' },
  'empty paragraph': { html: '<p>Text</p><p></p><p>a</p>', formed: '<p>Text</p><p></p><p>a</p>' },
  'empty paragraph with a break': { html: '<p>Text</p><p><br></p><p>a</p>', formed: '<p>Text</p><p></p><p>a</p>' },
  spaces: { html: '<p>  Text  a  </p>' },
  'no-break spaces': { html: '<p>&nbsp;Text&nbsp;&nbsp;a</p>', formed: '<p>&nbsp;Text&nbsp;&nbsp;a</p>' },
  'line break of the source': { html: '<p>Text\na</p>', formed: '<p>Text a</p>' },
  'line break': { html: '<p>Text<br>a</p>', formed: '<p>Text<br>a</p>' },
  'bold by style': { html: '<span style="font-weight:700">Text</span>', formed: '<p><strong>Text</strong></p>' },
  colour: { html: '<p><span style="color:red">Text</span></p>' },
  highlight: { html: '<p><mark>Text</mark></p>', formed: '<p><mark>Text</mark></p>' },
  headings: { html: '<h1>Text</h1><h6>a</h6>', formed: '<h1>Text</h1><h6>a</h6>' },
  'heading with an id': { html: '<h2 id="x">Text</h2>' },
  'nested list': {
    html: '<ul><li>Text<ul><li>a</li></ul></li></ul>',
    formed: '<ul><li><p>Text</p><ul><li><p>a</p></li></ul></li></ul>',
  },
  'divided text': { html: '<div>Text</div><div>a</div>', formed: '<p>Text</p><p>a</p>' },
  'centred paragraph': { html: '<p style="text-align:center">Text</p>' },
  table: { html: '<table><tr><td>Text</td><td>a</td></tr></table>', left: '<p>Text | a</p>' },
  image: { html: '<p>Text<img src="https://a.test/i.png" alt="i">a</p>', left: '<p>Text a</p>' },
  link: { html: '<p><a href="https://a.test/x">Text</a></p>', formed: '<p><a href="https://a.test/x">Text</a></p>' },
  'script link': { html: '<p><a href="javascript:alert(1)">Text</a></p>' },
  'script element': { html: '<p>Text</p><script>alert(1)</script>' },
  'style element': { html: '<style>p{}</style><p>Text</p>' },
  comment: { html: '<!-- c --><p>Text</p>' },
  'U+0007': { html: '<p>Text\u0007a</p>', formed: '<p>Text\u0007a</p>' },
  'U+0000': { html: '<p>Text\u0000a</p>' },
  'zero-width space': { html: '<p>Text\u200Ba</p>', formed: '<p>Text\u200Ba</p>' },
  'unpaired surrogate': { html: '<p>Text\uD800a</p>' },
}

function htmlOf(entered: string, way: InputWay): string | undefined {
  if (way === 'pasted as HTML') return Object.values(PASTED_HTML).find(({ html }) => html === entered)?.formed
  const format = way === 'typed' ? Object.values(TYPED_FORMATS).find((known) => known.text === entered) : undefined
  return format?.html ?? paragraphs(entered)
}

const richText = (kind: string, probes: readonly InputProbe[], sample = 'Text'): TextEntry => ({
  kind,
  sample,
  probes,
  multiline: true,
  rewrites: true,
  read: (sent, entered, way) => (sent === htmlOf(entered, way) ? entered : sent),
})

/** The fields of the test site that are filled with text. */
export const TEXT_ENTRIES = {
  text: text('one-line text'),
  textLimit: text('one-line text with a limit', { maxLength: 60, refuses: ['one over the limit'] }),
  lines: text('text of several lines', { multiline: true }),
  linesLimit: text('text of several lines with a limit', {
    multiline: true,
    maxLength: 60,
    refuses: ['one over the limit'],
  }),
  prose: richText('rich text', RICH_TEXT_PROBES),
  slug: text('address part', { sample: 'text' }),
  number: numberEntry('whole number', Number.isInteger),
  decimal: numberEntry('decimal number', () => true),
  percent: numberEntry('whole number from 0 to 100', (value) => Number.isInteger(value) && value >= 0 && value <= 100),
  time: {
    kind: 'time of day',
    sample: '09:30',
    probes: [
      ...BLANK_PROBES,
      ...texts({
        'digits only': '930',
        'point instead of colon': '9.30',
        'one-digit hour': '9:30',
        'one-digit parts': '9:3',
        seconds: '09:30:15',
        'between two steps': '09:07',
        'hour 25': '25:00',
        letters: 'abc',
      }),
    ],
    refuses: ['one-digit parts', 'seconds', 'hour 25', 'letters'],
    read: (sent) => sent ?? '',
  },
  webLink: linkEntry(
    'web address',
    'external',
    'url',
    'https://a.test/x',
    { 'no scheme': 'a.test', 'path of the site': '/about', 'umlaut domain': 'https://b\u00FCcher.test/\u00E4' },
    ['HTML', 'no scheme'],
  ),
  mail: {
    ...linkEntry(
      'email address',
      'email',
      'email',
      'a@b.test',
      { 'umlaut domain': 'a@b\u00FCcher.test', 'no at sign': 'a.test' },
      [],
    ),
    hints: { 'no at sign': /Das @ fehlt/ },
  },
  phone: linkEntry('phone number', 'tel', 'tel', '030 123', {}, []),
  data: {
    kind: 'JSON',
    sample: '{"a":1}',
    probes: [
      ...BLANK_PROBES,
      ...texts({
        'spaces between': '{ "a" : 1 }',
        'same key twice': '{"a":1,"a":2}',
        '20 digits': '12345678901234567890',
        'decimal zero': '1.0',
        'text with outer spaces': '"  a "',
        'missing bracket': '{"a":',
      }),
    ],
    refuses: ['missing bracket', '20 digits', 'same key twice'],
    multiline: true,
    read: (sent, entered) =>
      sent === null ? '' : JSON.stringify(sent) === withoutSpaces(entered) ? entered : JSON.stringify(sent),
  },
} satisfies Partial<Record<InputFieldName, TextEntry>>

/** The rich text field again, filled with HTML from the clipboard. */
export const HTML_ENTRY: TextEntry = richText(
  'rich text from HTML',
  texts(Object.fromEntries(Object.entries(PASTED_HTML).map(([name, { html }]) => [name, html]))),
  '<p>Text</p>',
)

/** Opens the settings of a link and returns its text (`last`) or the anchor on a page (`first`). */
export async function linkSettingControl(page: Page, field: Locator, control: 'first' | 'last'): Promise<Locator> {
  await field.locator('.ui-link-settings__trigger').click()
  return page.locator('.ui-popover').getByRole('textbox')[control]()
}

function linkSetting(
  kind: string,
  open: (page: Page, field: Locator) => Promise<unknown>,
  control: 'first' | 'last',
  member: string,
): TextEntry {
  return {
    ...text(kind),
    async control(page, field) {
      await open(page, field)
      return linkSettingControl(page, field, control)
    },
    read: (sent) => (isRecord(sent) ? (sent[member] ?? '') : ''),
  }
}

/** The text of a link and the anchor on its page, by the field that is used for them. `toWeb` and `toPage` give the link a target first. */
export function linkSettings(
  toWeb: (page: Page, field: Locator) => Promise<void>,
  toPage: (page: Page, field: Locator) => Promise<void>,
): ReadonlyArray<{ name: InputFieldName; part: string; entry: TextEntry }> {
  return [
    { name: 'link', part: 'text', entry: linkSetting('link text', toWeb, 'last', 'label') },
    { name: 'pageLink', part: 'anchor', entry: linkSetting('anchor', toPage, 'first', 'hash') },
  ]
}

/** The text field in the rows of a collection entry, whose row is added when it is entered first. */
export const ROW_TEXT: TextEntry = {
  ...text('one-line text'),
  async control(_page, field) {
    const control = field.locator('.ui-repeater__row input[type=text]').first()
    if ((await control.count()) === 0) await field.locator('.ui-repeater__add').click()
    return control
  },
  read: (sent) =>
    Array.isArray(sent) && sent.length === 1 && isRecord(sent[0]) && Object.keys(sent[0]).join() === 'text'
      ? sent[0].text
      : JSON.stringify(sent),
}

/** The probes of a form without a visible character, which a name must have. */
export const BLANK_TEXTS = ['empty', 'spaces', 'tab and line break only', 'no-break space only']

/** A text that a form of its own enters: every probe once, by keys where keys can enter it and otherwise pasted. `refuses` names the probes it must refuse. */
export function formText(kind: string, more: Pick<TextEntry, 'multiline' | 'refuses' | 'stores'> = {}): TextEntry {
  return text(kind, {
    ...more,
    probes: [...TEXT_PROBES.filter(({ name }) => name !== 'one over the limit'), ...CLIPBOARD_PROBES],
  })
}

/** The probes of an entry for one way of entering: those no key enters are not judged when typed, and none that needs a fixed result is judged without one. */
export function probesFor(entry: TextEntry, way: InputWay): InputProbe[] {
  if (way !== 'typed') return [...entry.probes]
  return entry.probes.map((probe) => ({
    ...probe,
    build(field: InputField) {
      const built = probe.build(field)
      return 'value' in built && !hasKeys(String(built.value), entry.multiline === true)
        ? { notJudged: 'no key enters it' }
        : built
    },
  }))
}

/** The value a probe should come to in the request: the text as entered, the corrected one where the server stores another form, or a refusal where it is no value of the field. */
export function expectedOf(entry: TextEntry, way: InputWay): InputField['expected'] {
  return (probe) => {
    if (entry.refuses?.includes(probe.name) === true) return { refused: true }
    const pasted = way === 'pasted as HTML' ? PASTED_HTML[probe.name] : undefined
    if (pasted?.left !== undefined) return { value: pasted.left, corrected: true }
    if (pasted !== undefined && pasted.formed === undefined) return undefined
    const { kind, sample, maxLength } = entry
    const built = probe.build({
      id: kind,
      source: '',
      kind,
      required: false,
      sample,
      ...(maxLength === undefined ? {} : { maxLength }),
    })
    if (!('value' in built)) return undefined
    const stored = typeof built.value === 'string' ? (entry.stores?.(built.value) ?? built.value) : built.value
    return { value: stored, corrected: stored !== built.value }
  }
}
