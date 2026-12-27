/** The places a field can be declared in. */
export const INPUT_PLACES = ['block', 'row', 'collection'] as const
export type InputPlace = (typeof INPUT_PLACES)[number]

/** A field of the test site, as each {@link InputPlace} declares it. */
export interface InputDeclaration {
  type: string
  options?: Readonly<Record<string, unknown>>
  relation?: { collection: string; many: boolean }
  /** The places that cannot have this field, with the reason. */
  missingIn?: Partial<Record<InputPlace, string>>
}

const CHOICES = [{ value: 'calm' }, { value: 'loud' }, { value: 'mild' }]

/**
 * Every kind of field the admin edits, by the name it has in the block `inputs`, in the rows of that block and in the
 * collection `inputs`, which the playground serves with `KESTREL_PLAYGROUND_INPUTS=1`.
 */
export const INPUT_FIELDS = {
  text: { type: 'text' },
  textLimit: { type: 'text', options: { maxLength: 60 } },
  lines: { type: 'text', options: { multiline: true } },
  linesLimit: { type: 'text', options: { multiline: true, maxLength: 60 } },
  prose: { type: 'richtext' },
  slug: { type: 'slug' },
  number: { type: 'number' },
  decimal: { type: 'number', options: { decimals: 2 } },
  percent: { type: 'number', options: { min: 0, max: 100, unit: '%' } },
  active: { type: 'boolean' },
  moment: { type: 'datetime' },
  day: { type: 'datetime', options: { precision: 'date' } },
  zone: { type: 'timeZone' },
  time: { type: 'time' },
  period: { type: 'dateRange' },
  days: { type: 'dateRange', options: { mode: 'date' } },
  hours: { type: 'dateRange', options: { mode: 'time' } },
  tone: { type: 'choice', options: { choices: CHOICES, display: 'select' } },
  toneButtons: { type: 'choice', options: { choices: CHOICES, display: 'buttons' } },
  tones: { type: 'choice', options: { choices: CHOICES, multiple: true, display: 'checkboxes' } },
  tonesInOrder: { type: 'choice', options: { choices: CHOICES, multiple: true, sortable: true } },
  link: { type: 'link' },
  webLink: { type: 'link', options: { types: ['external'] } },
  pageLink: { type: 'link', options: { types: ['internal'] } },
  mail: { type: 'link', options: { types: ['email'] } },
  phone: { type: 'link', options: { types: ['tel'] } },
  picture: { type: 'media', options: { accept: 'image' } },
  pictures: { type: 'media', options: { accept: 'image', multiple: true } },
  page: { type: 'relation', relation: { collection: 'pages', many: false } },
  pages: {
    type: 'relation',
    relation: { collection: 'pages', many: true },
    missingIn: { collection: 'a relation of a collection field holds one id' },
  },
  data: { type: 'json' },
  rows: { type: 'repeater' },
} as const satisfies Record<string, InputDeclaration>

export type InputFieldName = keyof typeof INPUT_FIELDS

/** The field types the admin has a component for and no website can declare, with the reason. */
export const TYPES_NO_SITE_DECLARES: Readonly<Record<string, string>> = {
  mounts: 'the settings show it for the collections that are mounted under a page',
}

/** The keys of a record with their own type. */
export const keysOf = <Held extends object>(record: Held): Array<Extract<keyof Held, string>> =>
  Object.keys(record).filter((key): key is Extract<keyof Held, string> => key in record)
