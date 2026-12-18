import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished } from 'vitest'
import DatePicker from './DatePicker.vue'
import DateRangePicker from './DateRangePicker.vue'

describe('KestrelUiDatePicker warning', () => {
  it('marks the date field with data-warning while warning is set', async () => {
    const wrapper = await mountSuspended(DatePicker, { props: { precision: 'date', modelValue: null, warning: true } })
    onTestFinished(() => wrapper.unmount())
    expect(wrapper.get('.ui-datepicker__field').attributes('data-warning')).toBe('true')
  })

  it('marks the range field with data-warning while warning is set', async () => {
    const wrapper = await mountSuspended(DateRangePicker, { props: { precision: 'date', modelValue: null, warning: true } })
    onTestFinished(() => wrapper.unmount())
    expect(wrapper.get('.ui-datepicker__field').attributes('data-warning')).toBe('true')
  })

  it('marks the date field read-only without disabling it', async () => {
    const wrapper = await mountSuspended(DatePicker, { props: { precision: 'date', modelValue: null, readonly: true } })
    onTestFinished(() => wrapper.unmount())
    const field = wrapper.get('.ui-datepicker__field')
    expect(field.attributes('data-readonly')).toBeDefined()
    expect(field.attributes('data-disabled')).toBeUndefined()
  })
})
