import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import { defineComponent, h, provide, ref } from 'vue'
import { en } from '#kestrel-admin/i18n/en'
import { viewOnlyKey } from '#kestrel-admin/composables/useViewOnly'
import type { SerializedBlock } from '#kestrel-admin/types/kestrel'
import BlockFields from './BlockFields.vue'

const base = { required: false, unique: false }
const fields: SerializedBlock['fields'] = {
  dated: { ...base, type: 'boolean', label: 'Show the date', default: true },
  plain: { ...base, type: 'boolean', label: 'Plain' },
  columns: { ...base, type: 'number', label: 'Columns', default: 3 },
  align: {
    ...base,
    type: 'choice',
    label: 'Align',
    default: 'end',
    options: {
      display: 'buttons',
      choices: [
        { value: 'start', label: 'Start' },
        { value: 'end', label: 'End' },
      ],
    },
  },
  heading: { ...base, type: 'text', label: 'Heading', default: 'News' },
  format: { ...base, type: 'text', label: 'Date format', condition: { field: 'dated', is: true } },
  links: {
    ...base,
    type: 'repeater',
    label: 'Links',
    default: [{ url: '/start' }],
    options: { fields: { url: { ...base, type: 'text', label: 'Address' } } },
  },
  body: { ...base, type: 'richtext', label: 'Body', default: '<p>Hello</p>' },
}
const def: SerializedBlock = { name: 'news', label: 'News', fields }

async function mountBlock(props: Record<string, unknown>, more: Record<string, unknown> = {}, viewOnly = false) {
  const updates: unknown[][] = []
  const Host = defineComponent({
    setup() {
      provide(viewOnlyKey, ref(viewOnly))
      return () =>
        h(BlockFields, {
          block: { id: 'b1', type: 'news', props },
          def,
          locale: 'en',
          disabled: viewOnly,
          onUpdate: (...args: unknown[]) => {
            updates.push(args)
          },
          ...more,
        })
    },
  })
  const wrapper = await mountSuspended(Host)
  const cell = (name: string) => wrapper.get(`[data-field-key="${name}"]`)
  const chosen = (name: string) =>
    cell(name)
      .findAll('[aria-pressed="true"]')
      .map((button) => button.text())
  const input = (name: string) => cell(name).get<HTMLInputElement>('input').element.value
  return { wrapper, updates, cell, chosen, input }
}

describe('the fields of a block whose stored props leave out a default', () => {
  it('show the default the site shows, and write nothing by being opened', async () => {
    const { updates, chosen, input, cell } = await mountBlock({})
    expect(chosen('dated')).toEqual([en['field.boolean.yes']])
    expect(chosen('align')).toEqual(['End'])
    expect([input('columns'), input('heading')]).toEqual(['3', 'News'])
    expect(
      cell('links')
        .findAll('input')
        .map((node) => node.element.value),
    ).toContain('/start')
    expect(cell('body').text()).toContain('Hello')
    expect(updates).toEqual([])
  })

  it('stay empty without a default', async () => {
    expect((await mountBlock({})).chosen('plain')).toEqual([])
  })

  it('show what is stored instead, an emptied value included', async () => {
    const { chosen, input } = await mountBlock({ dated: false, align: null, heading: '', columns: null })
    expect([chosen('dated'), chosen('align')]).toEqual([[en['field.boolean.no']], []])
    expect([input('columns'), input('heading')]).toEqual(['', ''])
  })

  it('write only the field that is changed', async () => {
    const { updates, cell } = await mountBlock({})
    await cell('dated')
      .findAll('button')
      .find((button) => button.text() === en['field.boolean.yes'])!
      .trigger('click')
    expect(updates).toEqual([])
    await cell('dated')
      .findAll('button')
      .find((button) => button.text() === en['field.boolean.no'])!
      .trigger('click')
    expect(updates).toEqual([['dated', false]])
  })

  it('show a field whose condition the default meets', async () => {
    expect((await mountBlock({})).wrapper.find('[data-field-key="format"]').exists()).toBe(true)
    expect((await mountBlock({ dated: false })).wrapper.find('[data-field-key="format"]').exists()).toBe(false)
  })

  it('name the default to a reader who may not write', async () => {
    const { input } = await mountBlock({}, {}, true)
    expect([input('dated'), input('plain'), input('columns'), input('align')]).toEqual([
      en['field.boolean.yes'],
      '',
      '3',
      'End',
    ])
  })

  it('are still marked as required', async () => {
    const required = {
      ...def,
      fields: { dated: { ...fields.dated!, required: true }, heading: { ...fields.heading!, required: true } },
    }
    const { cell, chosen, input } = await mountBlock({}, { def: required })
    expect([chosen('dated'), input('heading')]).toEqual([[en['field.boolean.yes']], 'News'])
    expect([
      cell('dated').find('.ui-fieldset__required').exists(),
      cell('heading').find('.ui-field__required').exists(),
    ]).toEqual([true, true])
  })

  it('compare a translation with the default of the source and copy it', async () => {
    const localized = { ...def, fields: { heading: fields.heading! } }
    const { cell, updates } = await mountBlock(
      { heading: 'Neuigkeiten' },
      { def: localized, localized: true, source: { locale: 'de', props: {} } },
    )
    expect(cell('heading').text()).toContain('News')
    await cell('heading').findAll('button').at(-1)!.trigger('click')
    expect(updates).toEqual([['heading', 'News']])
  })
})
