import type { ContentModelType } from '#kestrel/pipelines'
import type { CollectionUi } from '#kestrel/collections-ui'

const TONES = ['calm', 'loud', 'mild']
const TONE_CHOICES = TONES.map((value) => ({ value, label: value }))

/** Whether the playground has the collection `inputs`, a field of every kind, which only the tests of the editor's inputs need. */
export const withInputs = process.env.KESTREL_PLAYGROUND_INPUTS === '1'

export const inputsType = {
  kind: 'multi',
  fields: {
    text: { type: 'text' },
    textLimit: { type: 'text' },
    lines: { type: 'text' },
    linesLimit: { type: 'text' },
    prose: { type: 'richtext' },
    slug: { type: 'slug' },
    number: { type: 'number' },
    decimal: { type: 'number' },
    percent: { type: 'number' },
    active: { type: 'boolean' },
    moment: { type: 'date' },
    day: { type: 'date' },
    zone: { type: 'timeZone' },
    time: { type: 'time' },
    period: { type: 'dateRange' },
    days: { type: 'dateRange' },
    hours: { type: 'dateRange' },
    tone: { type: 'enum', options: TONES },
    toneButtons: { type: 'enum', options: TONES },
    tones: { type: 'json' },
    tonesInOrder: { type: 'json' },
    link: { type: 'json' },
    webLink: { type: 'json' },
    pageLink: { type: 'json' },
    mail: { type: 'json' },
    phone: { type: 'json' },
    picture: { type: 'ref', to: 'media' },
    pictures: { type: 'json' },
    page: { type: 'ref', to: 'pages' },
    data: { type: 'json' },
    rows: { type: 'json' },
  },
} satisfies ContentModelType

export const inputsUi: CollectionUi = {
  label: {
    singular: { en: 'Input', de: 'Eingabe' },
    plural: { en: 'Inputs', de: 'Eingaben' },
    new: { en: 'New input', de: 'Neue Eingabe' },
  },
  icon: 'list',
  fieldOverrides: {
    textLimit: { options: { maxLength: 60 } },
    lines: { options: { multiline: true } },
    linesLimit: { options: { multiline: true, maxLength: 60 } },
    decimal: { options: { decimals: 2 } },
    percent: { options: { min: 0, max: 100, unit: '%' } },
    day: { options: { precision: 'date' } },
    days: { options: { mode: 'date' } },
    hours: { options: { mode: 'time' } },
    toneButtons: { options: { display: 'buttons' } },
    tones: { type: 'choice', options: { choices: TONE_CHOICES, multiple: true, display: 'checkboxes' } },
    tonesInOrder: { type: 'choice', options: { choices: TONE_CHOICES, multiple: true, sortable: true } },
    link: { type: 'link' },
    webLink: { type: 'link', options: { types: ['external'] } },
    pageLink: { type: 'link', options: { types: ['internal'] } },
    mail: { type: 'link', options: { types: ['email'] } },
    phone: { type: 'link', options: { types: ['tel'] } },
    picture: { options: { accept: 'image' } },
    pictures: { type: 'media', options: { accept: 'image', multiple: true } },
    rows: { type: 'repeater', options: { fields: { text: { type: 'text' } } } },
  },
}
