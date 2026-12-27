import { afterEach, describe, expect, it, vi } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { boundaryCast } from '#kestrel/cast'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import DatetimeZoneNotice from './DatetimeZoneNotice.vue'

const DATE_FIELDS = {
  when: { type: 'datetime', label: 'When', options: { precision: 'date' } },
  title: { type: 'text', label: 'Title' },
}
const REPEATER_FIELDS = {
  dates: { type: 'repeater', label: 'Dates', options: { fields: { day: { type: 'datetime', label: 'Day' } } } },
}
const ZONED_FIELDS = {
  ...DATE_FIELDS,
  starts: { type: 'datetime', label: 'Starts', options: { zoneField: 'zone' } },
  zone: { type: 'timeZone', label: 'Zone' },
}
const TEXT_FIELDS = { title: { type: 'text', label: 'Title' } }

const SITE_ZONE = 'Europe/Berlin'

function mountNotice(fields: Record<string, unknown>, zone: string) {
  useRuntimeConfig().public.kestrelTimeZone = zone
  return mountSuspended(DatetimeZoneNotice, {
    props: { fields: boundaryCast<Record<string, FieldDef>>(fields, 'json') },
  })
}

describe('field/DatetimeZoneNotice', () => {
  afterEach(() => {
    useRuntimeConfig().public.kestrelTimeZone = SITE_ZONE
    vi.restoreAllMocks()
  })

  it.each([
    ['a date field', DATE_FIELDS],
    ['a date field in a repeater', REPEATER_FIELDS],
  ])('names the site time zone once for a form with %s', async (_name, fields) => {
    const wrapper = await mountNotice(fields, 'Europe/Berlin')
    expect(wrapper.findAll('.field-zone-hint').map((hint) => hint.text())).toEqual([
      en['field.datetime.zone_hint'].replace('{zone}', 'Europe/Berlin'),
    ])
    expect(wrapper.find('.ui-alert').exists()).toBe(false)
    wrapper.unmount()
  })

  it('leaves the site time zone to the help of the dates in a form with a field for the time zone, but still warns about an unknown one', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const known = await mountNotice(ZONED_FIELDS, 'Europe/Berlin')
    expect(known.text()).toBe('')
    known.unmount()
    const unknown = await mountNotice(ZONED_FIELDS, 'Mars/Olympus_Mons')
    expect(unknown.find('.ui-alert--warning').exists()).toBe(true)
    unknown.unmount()
  })

  it('warns once above the form when the browser does not know the site time zone', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const wrapper = await mountNotice(DATE_FIELDS, 'Mars/Olympus_Mons')
    const alert = wrapper.get('.ui-alert--warning')
    expect(alert.attributes('role')).toBe('alert')
    expect(alert.text()).toBe(en['field.datetime.zone_unknown'].replace('{zone}', 'Mars/Olympus_Mons'))
    expect(wrapper.find('.field-zone-hint').exists()).toBe(false)
    wrapper.unmount()
  })

  it.each([
    ['without a site time zone', DATE_FIELDS, ''],
    ['for a form without date fields', TEXT_FIELDS, 'Europe/Berlin'],
  ])('says nothing %s', async (_name, fields, zone) => {
    const wrapper = await mountNotice(fields, zone)
    expect(wrapper.text()).toBe('')
    wrapper.unmount()
  })
})
