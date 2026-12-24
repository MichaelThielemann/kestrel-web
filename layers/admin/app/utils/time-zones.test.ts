import { describe, expect, it } from 'vitest'
import { SITE_ZONE_VALUE, isKnownZone, zoneOffset, zoneOptions, zoneSelection } from './time-zones'

describe('isKnownZone', () => {
  it.each(['Europe/Berlin', 'America/New_York', 'UTC', 'Asia/Kolkata', 'Europe/Kiev', 'Etc/GMT+5'])('knows %j', (name) => {
    expect(isKnownZone(name)).toBe(true)
  })

  it.each(['', ' UTC', 'Mars/Olympus_Mons', '+02:00', 'europe/berlin', 'EUROPE/BERLIN', 'utc'])('does not know %j', (name) => {
    expect(isKnownZone(name)).toBe(false)
  })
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

describe('zoneOptions', () => {
  it('lists the site entry first, then the zones grouped by region with the offset of the given day', () => {
    const options = zoneOptions('', 'Site zone', 'Other', Date.UTC(2026, 6, 15, 12))
    expect(options[0]).toEqual({ value: SITE_ZONE_VALUE, label: 'Site zone' })
    expect(options.find((option) => option.value === 'Europe/Berlin')).toMatchObject({ group: 'Europe', detail: 'UTC+02:00' })
  })

  it('leaves out the site entry without a label and filters by the search text', () => {
    const options = zoneOptions('new york', null, 'Other')
    expect(options.map((option) => option.value)).toEqual(['America/New_York'])
  })
})

describe('zoneSelection', () => {
  it('stands for the site zone with null and keeps the name and offset of a stored zone', () => {
    expect(zoneSelection(null, 'Site zone')).toEqual({ value: SITE_ZONE_VALUE, label: 'Site zone' })
    expect(zoneSelection('America/New_York', 'Site zone', Date.UTC(2026, 0, 15))).toEqual({ value: 'America/New_York', label: 'America/New York', detail: 'UTC' + '-05:00' })
  })
})
