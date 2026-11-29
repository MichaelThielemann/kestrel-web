import { afterEach, describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { boundaryCast } from '#kestrel/cast'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import UiDatePicker from '../ui/DatePicker.vue'
import UiDateRangePicker from '../ui/DateRangePicker.vue'
import FieldDatetime from './Datetime.vue'

function mountField(options: Record<string, unknown>) {
  const field = boundaryCast<FieldDef>({ type: 'datetime', label: 'When', options }, 'json')
  return mountSuspended(FieldDatetime, { props: { field, name: 'When', locale: 'en', modelValue: null } })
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
})
