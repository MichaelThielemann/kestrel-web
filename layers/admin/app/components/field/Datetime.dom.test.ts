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

  it('shows the range picker in the admin language', async () => {
    document.cookie = 'kestrel-admin-lang=de; path=/'
    const wrapper = await mountField({ range: true })
    expect(wrapper.getComponent(UiDateRangePicker).props('locale')).toBe('de')
    wrapper.unmount()
  })
})
