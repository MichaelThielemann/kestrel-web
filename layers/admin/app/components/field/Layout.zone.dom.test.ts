import { afterEach, describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { boundaryCast } from '#kestrel/cast'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import UiCombobox from '../ui/Combobox.vue'
import UiDatePicker from '../ui/DatePicker.vue'
import UiDateRangePicker from '../ui/DateRangePicker.vue'
import DateZone from './DateZone.vue'
import Layout from './Layout.vue'

const SITE_ZONE = 'Europe/Berlin'
const NOON_UTC = Date.UTC(2026, 6, 1, 12, 0)

function field(definition: Record<string, unknown>): FieldDef {
  return boundaryCast<FieldDef>({ required: false, unique: false, ...definition }, 'json')
}

const starts = field({ type: 'datetime', label: 'Starts', options: { zoneField: 'zone' } })
const zone = (required = false) => field({ type: 'timeZone', label: 'Zone', required })

function mountLayout(fields: Record<string, FieldDef>, values: Record<string, unknown>, errors: Record<string, string> = {}) {
  return mountSuspended(Layout, { attachTo: document.body, props: { fields, values, errors, locale: 'en' } })
}

describe('a date field with a zoneField', () => {
  afterEach(() => {
    useRuntimeConfig().public.kestrelTimeZone = SITE_ZONE
  })

  it('lists the zone field only inside the date control', async () => {
    const wrapper = await mountLayout({ starts, zone: zone() }, { starts: NOON_UTC, zone: null })
    expect(wrapper.findAll('.ui-field-cell')).toHaveLength(1)
    expect(wrapper.findAll('[role="combobox"]')).toHaveLength(1)
    expect(wrapper.get('.field-date-zone').text()).toContain('Time zone')
    expect(wrapper.get('[role="combobox"]').attributes('aria-label')).toBe('Time zone of Starts')
    wrapper.unmount()
  })

  it('shows and enters the date in the zone of the sibling, null meaning the site zone', async () => {
    const wrapper = await mountLayout({ starts, zone: zone() }, { starts: NOON_UTC, zone: 'Asia/Tokyo' })
    const picker = wrapper.getComponent(UiDatePicker)
    expect(picker.props('modelValue')).toBe('2026-07-01T21:00')
    expect(picker.props('timeZone')).toBe('Asia/Tokyo')
    await wrapper.setProps({ values: { starts: NOON_UTC, zone: null } })
    expect(picker.props('modelValue')).toBe('2026-07-01T14:00')
    expect(picker.props('timeZone')).toBe(SITE_ZONE)
    wrapper.unmount()
  })

  it('keeps the wall-clock time when the zone changes and reports the new zone and the moved instant', async () => {
    const wrapper = await mountLayout({ starts, zone: zone() }, { starts: NOON_UTC, zone: null })
    await wrapper.getComponent(DateZone).getComponent(UiCombobox).setValue('Asia/Tokyo')
    const updates = wrapper.emitted('update') ?? []
    expect(updates).toContainEqual(['zone', 'Asia/Tokyo'])
    expect(updates).toContainEqual(['starts', Date.UTC(2026, 6, 1, 5, 0)])
    wrapper.unmount()
  })

  it('names the zone in the hint of the field', async () => {
    const wrapper = await mountLayout({ starts, zone: zone() }, { starts: NOON_UTC, zone: null })
    expect(wrapper.text()).toContain('keeps the entered date and time')
    wrapper.unmount()
  })

  it('takes no date until a required zone is chosen and shows the error of the hidden zone field', async () => {
    const wrapper = await mountLayout({ starts, zone: zone(true) }, { starts: null, zone: null }, { zone: 'Required.' })
    expect(wrapper.getComponent(UiDatePicker).props('disabled')).toBe(true)
    expect(wrapper.get('.ui-field__warning').text()).toContain('Choose the time zone first')
    expect(wrapper.get('.field-date-zone__error').text()).toContain('Required.')
    wrapper.unmount()
  })

  it('enters the date in the site zone and warns when the stored zone is unknown here', async () => {
    const wrapper = await mountLayout({ starts, zone: zone() }, { starts: NOON_UTC, zone: 'Mars/Olympus_Mons' })
    expect(wrapper.getComponent(UiDatePicker).props('timeZone')).toBe(SITE_ZONE)
    expect(wrapper.get('.ui-field__warning').text()).toContain('Mars/Olympus_Mons')
    wrapper.unmount()
  })

  it('needs no site time zone when its own zone is known', async () => {
    useRuntimeConfig().public.kestrelTimeZone = ''
    const wrapper = await mountLayout({ starts, zone: zone() }, { starts: NOON_UTC, zone: 'Asia/Tokyo' })
    expect(wrapper.getComponent(UiDatePicker).props('disabled')).toBe(false)
    wrapper.unmount()
  })

  it('applies one zone to both ends of a date range and offers none in mode time', async () => {
    const range = field({ type: 'dateRange', label: 'Period', options: { zoneField: 'zone' } })
    const wrapper = await mountLayout({ period: range, zone: zone() }, { period: { from: NOON_UTC, to: NOON_UTC + 3_600_000 }, zone: 'Asia/Tokyo' })
    expect(wrapper.getComponent(UiDateRangePicker).props('timeZone')).toBe('Asia/Tokyo')
    expect(wrapper.findAll('.ui-field-cell')).toHaveLength(1)
    wrapper.unmount()
    const hours = field({ type: 'dateRange', label: 'Hours', options: { mode: 'time', zoneField: 'zone' } })
    const timed = await mountLayout({ hours, zone: zone() }, { hours: { from: '09:00', to: '17:00' }, zone: null })
    expect(timed.find('.field-date-zone').exists()).toBe(false)
    expect(timed.findAll('.ui-field-cell')).toHaveLength(2)
    timed.unmount()
  })

  it('shows a zone field nobody names as a field of its own', async () => {
    const plain = field({ type: 'datetime', label: 'Starts' })
    const wrapper = await mountLayout({ starts: plain, zone: zone() }, { starts: NOON_UTC, zone: null })
    expect(wrapper.findAll('.ui-field-cell')).toHaveLength(2)
    expect(wrapper.find('.field-date-zone').exists()).toBe(false)
    wrapper.unmount()
  })
})
