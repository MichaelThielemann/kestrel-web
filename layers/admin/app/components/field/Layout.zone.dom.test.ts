import { afterEach, describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { boundaryCast } from '#kestrel/cast'
import { en } from '#kestrel-admin/i18n/en'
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

function mountLayout(
  fields: Record<string, FieldDef>,
  values: Record<string, unknown>,
  errors: Record<string, string> = {},
) {
  return mountSuspended(Layout, { attachTo: document.body, props: { fields, values, errors, locale: 'en' } })
}

describe('a date field with a zoneField', () => {
  afterEach(() => {
    useRuntimeConfig().public.kestrelTimeZone = SITE_ZONE
  })

  it('lists the zone field once, above the date field, labelled with the fields it serves', async () => {
    const wrapper = await mountLayout({ starts, zone: zone() }, { starts: NOON_UTC, zone: null })
    const cells = wrapper.findAll('.ui-field-cell')
    expect(cells).toHaveLength(2)
    expect(cells[0]?.findComponent(DateZone).exists()).toBe(true)
    expect(cells[1]?.findComponent(UiDatePicker).exists()).toBe(true)
    expect(wrapper.findAll('[role="combobox"]')).toHaveLength(1)
    expect(wrapper.get('.field-date-zone label').text()).toContain('Zone (for Starts)')
    wrapper.unmount()
  })

  it('names the site time zone in the help of the dates that read it, a repeater row included, and only beside a zone field', async () => {
    const siteZone = en['field.datetime.zone_hint'].replace('{zone}', SITE_ZONE)
    const deadline = field({ type: 'datetime', label: 'Deadline', hint: 'Last day to answer' })
    const dates = field({
      type: 'repeater',
      label: 'Dates',
      options: { fields: { day: field({ type: 'datetime', label: 'Day' }) } },
    })
    const values = { starts: NOON_UTC, zone: null, deadline: NOON_UTC, dates: [{ day: NOON_UTC }] }
    const helps = (wrapper: Awaited<ReturnType<typeof mountLayout>>) =>
      Object.fromEntries(
        ['starts', 'deadline', 'day'].map((name) => [
          name,
          wrapper.find(`[data-field-key="${name}"] .ui-field__hint`).exists()
            ? wrapper.get(`[data-field-key="${name}"] .ui-field__hint`).text()
            : '',
        ]),
      )
    const zoned = await mountLayout({ starts, zone: zone(), deadline, dates }, values)
    expect(helps(zoned)).toEqual({ starts: '', deadline: `Last day to answer. ${siteZone}`, day: siteZone })
    zoned.unmount()
    const plain = await mountLayout({ deadline, dates }, values)
    expect(helps(plain)).toMatchObject({ deadline: 'Last day to answer', day: '' })
    plain.unmount()
  })

  it('leaves no empty row where the zone field stands in the layout, at the top level and in a group', async () => {
    const rows = [
      { kind: 'row' as const, fields: ['starts'], tracks: [1] },
      { kind: 'row' as const, fields: ['zone'], tracks: [1] },
    ]
    const fields = { starts, zone: zone() }
    const values = { starts: NOON_UTC, zone: null }
    for (const layout of [rows, [{ kind: 'group' as const, label: 'Date', rows }]]) {
      const wrapper = await mountSuspended(Layout, { props: { layout, fields, values, locale: 'en' } })
      expect(wrapper.findAll('.ui-field-row').map((row) => row.findAll('.ui-field-cell').length)).toEqual([1, 1])
      wrapper.unmount()
    }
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

  it('puts the rule that a zone moves the point in time into the hint of the zone control', async () => {
    const wrapper = await mountLayout({ starts, zone: zone() }, { starts: NOON_UTC, zone: null })
    expect(wrapper.get('.field-date-zone').text()).toContain('keeps the entered date and time')
    wrapper.unmount()
  })

  it('serves several date fields with one zone control and moves every one of them when the zone changes', async () => {
    const period = field({ type: 'dateRange', label: 'Period', options: { zoneField: 'zone' } })
    const doors = field({ type: 'datetime', label: 'Doors', options: { precision: 'datetime', zoneField: 'zone' } })
    const wrapper = await mountLayout(
      { starts, period, doors, zone: zone() },
      { starts: NOON_UTC, period: { from: NOON_UTC, to: NOON_UTC + 7_200_000 }, doors: null, zone: null },
    )
    expect(wrapper.findAllComponents(DateZone)).toHaveLength(1)
    expect(wrapper.findAll('[role="combobox"]')).toHaveLength(1)
    expect(wrapper.get('.field-date-zone label').text()).toContain('Zone (for Starts, Period, and Doors)')
    await wrapper.getComponent(DateZone).getComponent(UiCombobox).setValue('Asia/Tokyo')
    const updates = wrapper.emitted('update') ?? []
    const moved = Date.UTC(2026, 6, 1, 5, 0)
    expect(updates).toContainEqual(['zone', 'Asia/Tokyo'])
    expect(updates).toContainEqual(['starts', moved])
    expect(updates).toContainEqual(['period', { from: moved, to: moved + 7_200_000 }])
    expect(updates.some(([name]) => name === 'doors')).toBe(false)
    wrapper.unmount()
  })

  it('leaves the dates as they are when the zone is chosen for the first time and no date is blocked on it', async () => {
    const wrapper = await mountLayout({ starts, zone: zone(true) }, { starts: null, zone: null })
    await wrapper.getComponent(DateZone).getComponent(UiCombobox).setValue('Asia/Tokyo')
    const updates = wrapper.emitted('update') ?? []
    expect(updates).toEqual([['zone', 'Asia/Tokyo']])
    wrapper.unmount()
  })

  it('reads the offsets of the zone list at the date of the field', async () => {
    const winter = Date.UTC(2026, 0, 15, 12, 0)
    const wrapper = await mountLayout({ starts, zone: zone() }, { starts: winter, zone: null })
    const offsetOfNewYork = (): string | undefined => {
      const options: unknown = wrapper.getComponent(DateZone).getComponent(UiCombobox).props('options')
      const found: unknown = Array.isArray(options)
        ? options.find(
            (option: unknown) =>
              typeof option === 'object' && option !== null && Reflect.get(option, 'value') === 'America/New_York',
          )
        : undefined
      const detail: unknown = typeof found === 'object' && found !== null ? Reflect.get(found, 'detail') : undefined
      return typeof detail === 'string' ? detail : undefined
    }
    expect(offsetOfNewYork()).toBe('UTC' + '-05:00')
    await wrapper.setProps({ values: { starts: Date.UTC(2026, 6, 15, 12, 0), zone: null } })
    expect(offsetOfNewYork()).toBe('UTC' + '-04:00')
    wrapper.unmount()
  })

  it('takes no date until a required zone is chosen, with the zone control above the date and its error on it', async () => {
    const wrapper = await mountLayout({ starts, zone: zone(true) }, { starts: null, zone: null }, { zone: 'Required.' })
    expect(wrapper.getComponent(UiDatePicker).props('disabled')).toBe(true)
    expect(wrapper.findAll('.ui-field__warning')).toHaveLength(0)
    const cells = wrapper.findAll('.ui-field-cell')
    expect(cells[0]?.findComponent(DateZone).exists()).toBe(true)
    expect(cells[0]?.get('.ui-field__error').text()).toContain('Required.')
    wrapper.unmount()
  })

  it('names the missing required zone once, at the zone control', async () => {
    const wrapper = await mountLayout({ starts, zone: zone(true) }, { starts: null, zone: null })
    expect(wrapper.findAll('.ui-field__warning')).toHaveLength(1)
    expect(wrapper.findComponent(DateZone).get('.ui-field__warning').text()).toContain('Choose the time zone first')
    wrapper.unmount()
  })

  it('keeps a stored time visible in UTC, read-only, until the required zone is chosen', async () => {
    const wrapper = await mountLayout({ starts, zone: zone(true) }, { starts: NOON_UTC, zone: null })
    const picker = wrapper.getComponent(UiDatePicker)
    expect(picker.props('timeZone')).toBe('UTC')
    expect(picker.props('readonly')).toBe(true)
    expect(picker.props('disabled')).toBe(false)
    expect(
      wrapper
        .findAll('.ui-field__label')
        .map((label) => label.text())
        .some((text) => text.includes('(UTC)')),
    ).toBe(true)
    expect(wrapper.findAll('.ui-field__warning')).toHaveLength(1)
    expect(wrapper.findComponent(DateZone).get('.ui-field__warning').text()).toBe(
      'The stored point in time is kept; choose the time zone first.',
    )
    wrapper.unmount()
  })

  it('enters the date in the site zone and warns when the stored zone is unknown here', async () => {
    const wrapper = await mountLayout({ starts, zone: zone() }, { starts: NOON_UTC, zone: 'Mars/Olympus_Mons' })
    expect(wrapper.getComponent(UiDatePicker).props('timeZone')).toBe(SITE_ZONE)
    const warnings = wrapper.findAll('.ui-field__warning')
    expect(warnings).toHaveLength(1)
    expect(warnings[0]!.text()).toContain('Mars/Olympus Mons')
    expect(wrapper.findComponent(DateZone).find('.ui-field__warning').exists()).toBe(true)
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
    const wrapper = await mountLayout(
      { period: range, zone: zone() },
      { period: { from: NOON_UTC, to: NOON_UTC + 3_600_000 }, zone: 'Asia/Tokyo' },
    )
    expect(wrapper.getComponent(UiDateRangePicker).props('timeZone')).toBe('Asia/Tokyo')
    expect(wrapper.findAll('.ui-field-cell')).toHaveLength(2)
    wrapper.unmount()
    const hours = field({ type: 'dateRange', label: 'Hours', options: { mode: 'time', zoneField: 'zone' } })
    const timed = await mountLayout({ hours, zone: zone() }, { hours: { from: '09:00', to: '17:00' }, zone: null })
    expect(timed.findComponent(DateZone).exists()).toBe(false)
    expect(timed.findAll('.ui-field-cell')).toHaveLength(2)
    timed.unmount()
  })

  it('shows a zone field nobody names as a field of its own', async () => {
    const plain = field({ type: 'datetime', label: 'Starts' })
    const wrapper = await mountLayout({ starts: plain, zone: zone() }, { starts: NOON_UTC, zone: null })
    expect(wrapper.findAll('.ui-field-cell')).toHaveLength(2)
    expect(wrapper.findComponent(DateZone).exists()).toBe(false)
    wrapper.unmount()
  })
})
