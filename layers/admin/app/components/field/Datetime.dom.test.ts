import { afterEach, describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { boundaryCast } from '#kestrel/cast'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import UiDatePicker from '../ui/DatePicker.vue'
import UiDateRangePicker from '../ui/DateRangePicker.vue'
import FieldDatetime from './Datetime.vue'

function mountField(options: Record<string, unknown>, modelValue: unknown = null) {
  const field = boundaryCast<FieldDef>({ type: 'datetime', label: 'When', options }, 'json')
  return mountSuspended(FieldDatetime, { props: { field, name: 'When', locale: 'en', modelValue: boundaryCast<number | null>(modelValue, 'json') } })
}

describe('field/Datetime', () => {
  afterEach(() => {
    document.cookie = 'kestrel-admin-lang=; Max-Age=0; path=/'
  })

  it('shows the picker in the admin language', async () => {
    document.cookie = 'kestrel-admin-lang=de; path=/'
    const wrapper = await mountField({})
    expect(wrapper.getComponent(UiDatePicker).props('locale')).toBe('de')
    wrapper.unmount()
  })

  it('renders the single picker and writes a number when the range option is set', async () => {
    const wrapper = await mountField({ range: true })
    expect(wrapper.findComponent(UiDateRangePicker).exists()).toBe(false)
    await wrapper.getComponent(UiDatePicker).setValue('2026-03-04T10:30')
    const emitted = wrapper.emitted('update:modelValue')
    expect(emitted).toHaveLength(1)
    expect(typeof emitted?.[0]?.[0]).toBe('number')
    wrapper.unmount()
  })

  it.each([
    ['a stored range object', { start: 1, end: 2 }],
    ['a stored string', '2026-03-04'],
    ['a number that is not finite', Number.NaN],
  ])('says that %s cannot be shown', async (_name, stored) => {
    const wrapper = await mountField({}, stored)
    const hint = wrapper.get('.ui-field__hint')
    expect(hint.text()).toBe(en['field.datetime.unreadable'])
    expect(wrapper.get('[aria-describedby]').attributes('aria-describedby')).toContain(hint.attributes('id'))
    wrapper.unmount()
  })

  it.each([[null], [''], [1_767_225_600_000]])('shows no hint for %s', async (stored) => {
    const wrapper = await mountField({}, stored)
    expect(wrapper.find('.ui-field__hint').exists()).toBe(false)
    wrapper.unmount()
  })
})
