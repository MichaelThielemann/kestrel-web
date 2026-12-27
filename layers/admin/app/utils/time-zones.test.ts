import { describe, expect, it } from 'vitest'
import { SITE_ZONE_VALUE, isKnownZone, zoneOffset, zoneOptions, zoneSelection, type SiteZone } from './time-zones'

describe('isKnownZone', () => {
  it.each(['Europe/Berlin', 'America/New_York', 'UTC', 'Asia/Kolkata', 'Europe/Kiev', 'Etc/GMT+5'])(
    'knows %j',
    (name) => {
      expect(isKnownZone(name)).toBe(true)
    },
  )

  it.each(['', ' UTC', 'Mars/Olympus_Mons', '+02:00', 'europe/berlin', 'EUROPE/BERLIN', 'utc'])(
    'does not know %j',
    (name) => {
      expect(isKnownZone(name)).toBe(false)
    },
  )
})

describe('zoneOffset', () => {
  const winter = Date.UTC(2026, 0, 15, 12)
  const summer = Date.UTC(2026, 6, 15, 12)

  it('gives the offset the zone has on the given day, standard or daylight saving time', () => {
    expect(zoneOffset('Europe/Berlin', winter)).toBe('UTC+01:00')
    expect(zoneOffset('Europe/Berlin', summer)).toBe('UTC+02:00')
    expect(zoneOffset('America/New_York', winter)).toBe('UTC' + '-05:00')
    expect(zoneOffset('America/New_York', summer)).toBe('UTC' + '-04:00')
  })

  it('gives the current offset without a day, and nothing for an unknown zone', () => {
    expect(zoneOffset('Asia/Tokyo')).toBe('UTC+09:00')
    expect(zoneOffset('UTC')).toMatch(/^UTC(\+00:00)?$/)
    expect(zoneOffset('Mars/Olympus_Mons')).toBe('')
  })
})

const site: SiteZone = { zone: 'America/New_York', title: 'Site default', mark: 'Default' }
const summer = Date.UTC(2026, 6, 15, 12)

describe('zoneOptions', () => {
  it('lists the site time zone first under a heading of its own, then the zones grouped by region with the offset of the given day', () => {
    const options = zoneOptions('', site, 'Other', summer)
    expect(options[0]).toEqual({
      value: SITE_ZONE_VALUE,
      label: 'America/New York',
      detail: 'UTC' + '-04:00',
      group: 'Site default',
    })
    expect(options.find((option) => option.value === 'Europe/Berlin')).toMatchObject({
      group: 'Europe',
      detail: 'UTC+02:00',
    })
  })

  it.each([
    ['its name', 'new york'],
    ['what it is', 'default'],
  ])('finds the site time zone by %s', (_name, term) => {
    expect(zoneOptions(term, site, 'Other')[0]?.value).toBe(SITE_ZONE_VALUE)
  })

  it('leaves the site time zone out of a search for another zone', () => {
    expect(zoneOptions('berlin', site, 'Other').map((option) => option.value)).toEqual(['Europe/Berlin'])
  })

  it('offers the default of a site without a time zone by its title alone', () => {
    expect(zoneOptions('', { ...site, zone: null }, 'Other')[0]).toEqual({
      value: SITE_ZONE_VALUE,
      label: 'Site default',
    })
  })

  it('leaves out the site entry without a site and filters by the search text', () => {
    const options = zoneOptions('new york', null, 'Other')
    expect(options.map((option) => option.value)).toEqual(['America/New_York'])
  })
})

describe('zoneSelection', () => {
  it('names the site time zone and its mark for null and keeps the name and offset of a stored zone', () => {
    expect(zoneSelection(null, site)).toEqual({ value: SITE_ZONE_VALUE, label: 'America/New York', detail: 'Default' })
    expect(zoneSelection(null, { ...site, zone: null })).toEqual({ value: SITE_ZONE_VALUE, label: 'Site default' })
    expect(zoneSelection('America/New_York', site, Date.UTC(2026, 0, 15))).toEqual({
      value: 'America/New_York',
      label: 'America/New York',
      detail: 'UTC' + '-05:00',
    })
  })
})
