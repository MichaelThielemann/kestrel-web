import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import { h, provide, ref, type Component } from 'vue'
import { en } from '#kestrel-admin/i18n/en'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import { boundaryCast } from '#kestrel/cast'
import { viewOnlyKey } from '../../composables/useViewOnly'
import FieldBoolean from './Boolean.vue'
import FieldChoice from './Choice.vue'
import FieldDateRange from './DateRange.vue'
import FieldLink from './Link.vue'
import FieldNumber from './Number.vue'
import FieldRepeater from './Repeater.vue'
import FieldRichtext from './Richtext.vue'

function field(def: Record<string, unknown>): FieldDef {
  return boundaryCast<FieldDef>({ required: true, ...def }, 'json')
}

const choices = [
  { label: 'Red', value: 'red' },
  { label: 'Blue', value: 'blue' },
]

async function mountViewOnly(component: Component, props: Record<string, unknown>) {
  const Host = {
    setup() {
      provide(viewOnlyKey, ref(true))
      return () => h(component, props)
    },
  }
  return mountSuspended(Host)
}

describe('fields shown to a reader who may not write', () => {
  it('shows a date range read-only, without the buttons that change it', async () => {
    const wrapper = await mountViewOnly(FieldDateRange, {
      field: field({ type: 'dateRange', required: false, options: { mode: 'time' } }),
      name: 'Opening hours',
      locale: 'en',
      disabled: true,
      modelValue: { from: '09:00', to: '17:30' },
    })
    const inputs = wrapper.findAll('input')
    expect(inputs.map((input) => (input.element as HTMLInputElement).value)).toEqual(['09:00', '17:30'])
    expect(
      inputs.every((input) => input.attributes('readonly') !== undefined && input.attributes('disabled') === undefined),
    ).toBe(true)
  })

  it('shows a single choice as read-only text like the other read-only values, without chips and without a required marker', async () => {
    const wrapper = await mountViewOnly(FieldChoice, {
      field: field({ type: 'choice', options: { choices } }),
      name: 'Colour',
      locale: 'en',
      modelValue: 'blue',
    })
    const input = wrapper.get('input')
    expect((input.element as HTMLInputElement).value).toBe('Blue')
    expect(input.attributes('readonly')).toBeDefined()
    expect(wrapper.find('.ui-value-chips').exists()).toBe(false)
    expect(wrapper.find('select').exists()).toBe(false)
    expect(wrapper.find('.ui-fieldset__required').exists()).toBe(false)
  })

  it('shows an empty single choice as an empty read-only field', async () => {
    const wrapper = await mountViewOnly(FieldChoice, {
      field: field({ type: 'choice', options: { choices } }),
      name: 'Colour',
      locale: 'en',
      modelValue: null,
    })
    expect((wrapper.get('input').element as HTMLInputElement).value).toBe('')
  })

  it('shows a dash for an empty read-only multiple choice', async () => {
    const wrapper = await mountViewOnly(FieldChoice, {
      field: field({ type: 'choice', options: { choices, multiple: true } }),
      name: 'Colours',
      locale: 'en',
      modelValue: [],
    })
    expect(wrapper.get('.ui-value-chips--empty').text()).toBe('—no value')
  })

  it('shows a multiple choice as chips and no checkbox', async () => {
    const wrapper = await mountViewOnly(FieldChoice, {
      field: field({ type: 'choice', options: { choices, multiple: true } }),
      name: 'Colours',
      locale: 'en',
      modelValue: ['red', 'blue'],
    })
    expect(wrapper.findAll('.ui-value-chips li').map((li) => li.text())).toEqual(['Red', 'Blue'])
    expect(wrapper.find('input').exists()).toBe(false)
    expect(wrapper.find('.ui-fieldset__required').exists()).toBe(false)
  })

  it('shows a boolean as text', async () => {
    const wrapper = await mountViewOnly(FieldBoolean, {
      field: field({ type: 'boolean' }),
      name: 'Active',
      locale: 'en',
      modelValue: true,
    })
    expect((wrapper.get('input').element as HTMLInputElement).value).toBe(en['field.boolean.yes'])
    expect(wrapper.find('button').exists()).toBe(false)
  })

  it('shows a number with its unit as text', async () => {
    const wrapper = await mountViewOnly(FieldNumber, {
      field: field({ type: 'number', options: { unit: 'kg' } }),
      name: 'Weight',
      locale: 'en',
      modelValue: 12,
    })
    const input = wrapper.get('input')
    expect((input.element as HTMLInputElement).value).toBe('12 kg')
    expect(input.attributes('readonly')).toBeDefined()
  })

  it('shows rich text without its toolbar', async () => {
    const wrapper = await mountViewOnly(FieldRichtext, {
      field: field({ type: 'richtext' }),
      name: 'Body',
      locale: 'en',
      modelValue: '<p>Text</p>',
    })
    expect(wrapper.find('.ui-richtext').exists()).toBe(true)
    expect(wrapper.find('.ui-rt-toolbar').exists()).toBe(false)
  })

  it('keeps the rich text toolbar for a reader who may write', async () => {
    const wrapper = await mountSuspended(FieldRichtext, {
      props: { field: field({ type: 'richtext' }), name: 'Body', locale: 'en', modelValue: '<p>Text</p>' },
    })
    expect(wrapper.find('.ui-rt-toolbar').exists()).toBe(true)
  })

  it('shows an external link as a read-only address, not as a disabled field, and offers no clear or settings button', async () => {
    const wrapper = await mountViewOnly(FieldLink, {
      field: field({ type: 'link' }),
      name: 'Link',
      locale: 'en',
      disabled: true,
      modelValue: { type: 'external', url: 'https://example.test/' },
    })
    const input = wrapper.get('input')
    expect((input.element as HTMLInputElement).value).toBe('https://example.test/')
    expect(input.attributes('readonly')).toBeDefined()
    expect(input.attributes('disabled')).toBeUndefined()
    expect(wrapper.findAll('button')).toHaveLength(0)
  })

  it('shows an internal link as one read-only field instead of a disabled area select and search', async () => {
    const wrapper = await mountViewOnly(FieldLink, {
      field: field({ type: 'link' }),
      name: 'Link',
      locale: 'en',
      disabled: true,
      modelValue: { type: 'internal', collection: 'pages', id: 'p1' },
    })
    const inputs = wrapper.findAll('input')
    expect(inputs).toHaveLength(1)
    expect(inputs[0]!.attributes('readonly')).toBeDefined()
    expect(wrapper.find('[role="combobox"]').exists()).toBe(false)
    expect(wrapper.findAll('button')).toHaveLength(0)
  })

  it('names an empty list as none, without a way to add a row', async () => {
    const wrapper = await mountViewOnly(FieldRepeater, {
      field: field({ type: 'repeater', options: { fields: { label: { type: 'text' } } } }),
      name: 'Children',
      locale: 'en',
      modelValue: [],
    })
    expect(wrapper.get('.ui-repeater__none').text()).toBe(en['field.repeater.none'])
    expect(wrapper.find('.ui-repeater__add').exists()).toBe(false)
  })
})
