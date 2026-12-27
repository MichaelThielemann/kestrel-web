import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it } from 'vitest'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import { useAdminLang } from '../../composables/useAdminLang'
import FieldRenderer from './Renderer.vue'

afterEach(() => {
  useAdminLang().value = 'en'
})

async function counterOf(field: FieldDef, modelValue: unknown, adminLang = 'en') {
  useAdminLang().value = adminLang
  const wrapper = await mountSuspended(FieldRenderer, { props: { field, name: 'f', locale: 'en', modelValue } })
  const counter = wrapper.find('.ui-field__head .ui-field__counter, .ui-fieldset__legend .ui-fieldset__counter')
  const text = counter.exists() ? counter.text() : null
  wrapper.unmount()
  return text
}

describe('the counter in the label row of a field', () => {
  it('shows the length against the maximum of a text field', async () => {
    expect(await counterOf({ type: 'text', label: 'Title', options: { maxLength: 60 } }, 'Our services')).toBe(
      '12 / 60',
    )
    expect(await counterOf({ type: 'text', label: 'Title', options: { maxLength: 60 } }, null)).toBe('0 / 60')
  })

  it('shows none for a text field without a maximum', async () => {
    expect(await counterOf({ type: 'text', label: 'Title' }, 'Our services')).toBeNull()
  })

  it('names the range of a number field in the language of the admin', async () => {
    expect(await counterOf({ type: 'number', label: 'Gap', options: { min: 0, max: 10 } }, 2)).toBe('0 to 10')
    expect(await counterOf({ type: 'number', label: 'Gap', options: { min: 0, max: 10 } }, 2, 'de')).toBe('0 bis 10')
    expect(await counterOf({ type: 'number', label: 'Gap', options: { max: 10 } }, 2)).toBe('Up to 10')
    expect(await counterOf({ type: 'number', label: 'Gap', options: { min: 1 } }, 2)).toBe('From 1')
    expect(await counterOf({ type: 'number', label: 'Gap' }, 2)).toBeNull()
  })

  it('counts the chosen values of a multiple choice in its legend', async () => {
    const field: FieldDef = {
      type: 'choice',
      label: 'Share',
      options: {
        multiple: true,
        choices: [
          { value: 'a', label: 'A' },
          { value: 'b', label: 'B' },
          { value: 'c', label: 'C' },
        ],
      },
    }
    expect(await counterOf(field, ['a', 'c'])).toBe('2 of 3')
    expect(await counterOf(field, ['a', 'c'], 'de')).toBe('2 von 3')
    const single: FieldDef = {
      type: 'choice',
      label: 'Share',
      options: { multiple: false, choices: [{ value: 'a', label: 'A' }] },
    }
    expect(await counterOf(single, 'a')).toBeNull()
  })

  it.each<[string, FieldDef, unknown[], unknown[]]>([
    ['files', { type: 'media', label: 'Gallery', options: { multiple: true, max: 1 } }, ['f1'], ['f1', 'f2']],
    [
      'values',
      {
        type: 'choice',
        label: 'Share',
        options: {
          multiple: true,
          max: 1,
          choices: [
            { value: 'a', label: 'A' },
            { value: 'b', label: 'B' },
          ],
        },
      },
      ['a'],
      ['a', 'b'],
    ],
    [
      'sortable values',
      {
        type: 'choice',
        label: 'Share',
        options: {
          multiple: true,
          sortable: true,
          max: 1,
          choices: [
            { value: 'a', label: 'A' },
            { value: 'b', label: 'B' },
          ],
        },
      },
      ['a'],
      ['a', 'b'],
    ],
    [
      'rows',
      { type: 'repeater', label: 'Rows', options: { max: 1, fields: { label: { type: 'text' } } } },
      [{ label: 'First' }],
      [{ label: 'First' }, { label: 'Second' }],
    ],
  ])(
    'takes the warning colour for more %s than allowed, not for the largest allowed number or another warning',
    async (_name, field, full, tooMany) => {
      const coloured = async (modelValue: unknown, gap?: string) => {
        const wrapper = await mountSuspended(FieldRenderer, {
          props: { field, name: 'f', locale: 'en', modelValue, gap },
        })
        expect(wrapper.find('.ui-field__warning, .ui-fieldset__warning').exists()).toBe(!!gap)
        const found = wrapper.find('.ui-field__counter--warning, .ui-fieldset__counter--warning').exists()
        wrapper.unmount()
        return found
      }
      expect(await coloured(full)).toBe(false)
      expect(await coloured(tooMany, 'Too many')).toBe(true)
      expect(await coloured([], 'Required')).toBe(false)
    },
  )
})
