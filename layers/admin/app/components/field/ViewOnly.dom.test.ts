import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import { h, provide, ref, type Component } from 'vue'
import { en } from '#kestrel-admin/i18n/en'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import { boundaryCast } from '#kestrel/cast'
import { viewOnlyKey } from '../../composables/useViewOnly'
import FieldBoolean from './Boolean.vue'
import FieldChoice from './Choice.vue'
import FieldNumber from './Number.vue'
import FieldRichtext from './Richtext.vue'

function field(def: Record<string, unknown>): FieldDef {
  return boundaryCast<FieldDef>({ required: true, ...def }, 'json')
}

const choices = [{ label: 'Red', value: 'red' }, { label: 'Blue', value: 'blue' }]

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
  it('shows a single choice as selectable text without a required marker', async () => {
    const wrapper = await mountViewOnly(FieldChoice, { field: field({ type: 'choice', options: { choices } }), name: 'Colour', locale: 'en', modelValue: 'blue' })
    const input = wrapper.get('input')
    expect((input.element as HTMLInputElement).value).toBe('Blue')
    expect(input.attributes('readonly')).toBeDefined()
    expect(input.attributes('required')).toBeUndefined()
    expect(wrapper.find('select').exists()).toBe(false)
    expect(wrapper.find('.ui-field__required').exists()).toBe(false)
  })

  it('shows a dash for an empty read-only field', async () => {
    const wrapper = await mountViewOnly(FieldChoice, { field: field({ type: 'choice', options: { choices } }), name: 'Colour', locale: 'en', modelValue: null })
    expect(wrapper.get('input').attributes('placeholder')).toBe('—')
  })

  it('shows a multiple choice as chips and no checkbox', async () => {
    const wrapper = await mountViewOnly(FieldChoice, { field: field({ type: 'choice', options: { choices, multiple: true } }), name: 'Colours', locale: 'en', modelValue: ['red', 'blue'] })
    expect(wrapper.findAll('.ui-value-chips li').map((li) => li.text())).toEqual(['Red', 'Blue'])
    expect(wrapper.find('input').exists()).toBe(false)
    expect(wrapper.find('.ui-fieldset__required').exists()).toBe(false)
  })

  it('shows a boolean as text', async () => {
    const wrapper = await mountViewOnly(FieldBoolean, { field: field({ type: 'boolean' }), name: 'Active', locale: 'en', modelValue: true })
    expect((wrapper.get('input').element as HTMLInputElement).value).toBe(en['field.boolean.yes'])
    expect(wrapper.find('button').exists()).toBe(false)
  })

  it('shows a number with its unit as text', async () => {
    const wrapper = await mountViewOnly(FieldNumber, { field: field({ type: 'number', options: { unit: 'kg' } }), name: 'Weight', locale: 'en', modelValue: 12 })
    const input = wrapper.get('input')
    expect((input.element as HTMLInputElement).value).toBe('12 kg')
    expect(input.attributes('readonly')).toBeDefined()
  })

  it('shows rich text without its toolbar', async () => {
    const wrapper = await mountViewOnly(FieldRichtext, { field: field({ type: 'richtext' }), name: 'Body', locale: 'en', modelValue: '<p>Text</p>' })
    expect(wrapper.find('.ui-richtext').exists()).toBe(true)
    expect(wrapper.find('.ui-rt-toolbar').exists()).toBe(false)
  })

  it('keeps the rich text toolbar for a reader who may write', async () => {
    const wrapper = await mountSuspended(FieldRichtext, { props: { field: field({ type: 'richtext' }), name: 'Body', locale: 'en', modelValue: '<p>Text</p>' } })
    expect(wrapper.find('.ui-rt-toolbar').exists()).toBe(true)
  })
})
