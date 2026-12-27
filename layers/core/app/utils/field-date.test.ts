import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const FIRST_OF_DECEMBER_IN_BERLIN = 1796079600000
const processZone = process.env.TZ

async function load(kestrelTimeZone: unknown): Promise<typeof import('./field-date')> {
  vi.stubGlobal('useRuntimeConfig', () => ({ public: { kestrelTimeZone } }))
  return import('./field-date')
}

describe('formatFieldDate', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    if (processZone === undefined) delete process.env.TZ
    else process.env.TZ = processZone
  })

  it('writes the day in the site time zone whatever zone the process runs in', async () => {
    const { formatFieldDate } = await load('Europe/Berlin')
    for (const zone of ['UTC', 'America/Los_Angeles', 'Pacific/Auckland']) {
      process.env.TZ = zone
      expect(formatFieldDate(FIRST_OF_DECEMBER_IN_BERLIN, 'de-DE', 'date'), zone).toBe('01.12.2026')
    }
  })

  it('writes the time of a datetime in the site time zone', async () => {
    process.env.TZ = 'UTC'
    const { formatFieldDate } = await load('Europe/Berlin')
    expect(formatFieldDate(Date.UTC(2026, 11, 1, 17, 30), 'de-DE', 'datetime')).toBe('01.12.2026, 18:30')
  })

  it('writes a date in the zone of its zone field, an empty zone meaning UTC and none the site zone', async () => {
    const { formatFieldDate } = await load('Europe/Berlin')
    const noon = Date.UTC(2026, 6, 1, 23, 30)
    expect(formatFieldDate(noon, 'de-DE', 'datetime', undefined, 'Asia/Tokyo')).toBe('02.07.2026, 08:30')
    expect(formatFieldDate(noon, 'de-DE', 'datetime', undefined, 'America/New_York')).toBe('01.07.2026, 19:30')
    expect(formatFieldDate(noon, 'de-DE', 'datetime', undefined, undefined)).toBe('02.07.2026, 01:30')
  })

  it('formats in UTC without a site time zone, so that server and browser agree', async () => {
    process.env.TZ = 'Europe/Berlin'
    const { formatFieldDate } = await load('')
    expect(formatFieldDate(FIRST_OF_DECEMBER_IN_BERLIN, 'de-DE', 'date')).toBe('30.11.2026')
  })

  it('takes format options of the caller but keeps the site time zone', async () => {
    process.env.TZ = 'UTC'
    const { formatFieldDate } = await load('Europe/Berlin')
    expect(formatFieldDate(FIRST_OF_DECEMBER_IN_BERLIN, 'de-DE', 'date', { dateStyle: 'long', timeZone: 'UTC' })).toBe(
      '1. Dezember 2026',
    )
  })

  it('takes the zone from its argument without reading the runtime config', async () => {
    process.env.TZ = 'UTC'
    vi.stubGlobal('useRuntimeConfig', () => {
      throw new Error('no Nuxt app context')
    })
    const { formatFieldDate } = await import('./field-date')
    expect(formatFieldDate(FIRST_OF_DECEMBER_IN_BERLIN, 'de-DE', 'date', undefined, 'Europe/Berlin')).toBe('01.12.2026')
    expect(formatFieldDate(FIRST_OF_DECEMBER_IN_BERLIN, 'de-DE', 'date', undefined, '')).toBe('30.11.2026')
  })

  it('gives an empty string for a value that is not a finite number', async () => {
    const { formatFieldDate } = await load('Europe/Berlin')
    for (const value of [null, undefined, Number.NaN, '2026-12-01', { start: 1 }])
      expect(formatFieldDate(value, 'de-DE'), String(value)).toBe('')
  })

  it('falls back to English for a locale Intl does not take', async () => {
    const { formatFieldDate } = await load('Europe/Berlin')
    expect(
      formatFieldDate(FIRST_OF_DECEMBER_IN_BERLIN, 'not a locale', 'date', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      }),
    ).toBe('December 1, 2026')
  })

  it('formats in UTC instead of throwing a RangeError for a zone the runtime does not know, and reports it once', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { formatFieldDate, siteTimeZone } = await load('Europe/Berln')
    expect(formatFieldDate(FIRST_OF_DECEMBER_IN_BERLIN, 'de-DE', 'date')).toBe('30.11.2026')
    expect(formatFieldDate(FIRST_OF_DECEMBER_IN_BERLIN, 'de-DE', 'date')).toBe('30.11.2026')
    expect(siteTimeZone()).toEqual({ state: 'unknown', name: 'Europe/Berln' })
    expect(error).toHaveBeenCalledTimes(1)
    expect(String(error.mock.calls[0]?.[0])).toContain('"Europe/Berln" (runtimeConfig.public.kestrelTimeZone)')
  })
})

describe('siteTimeZone', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('reads an empty or missing value as no site time zone', async () => {
    for (const value of ['', '  ', undefined]) {
      vi.resetModules()
      expect((await load(value)).siteTimeZone(), String(value)).toEqual({ state: 'unset' })
    }
  })

  it('reads a known name without the spaces around it', async () => {
    expect((await load(' Europe/Berlin ')).siteTimeZone()).toEqual({ state: 'set', name: 'Europe/Berlin' })
  })
})

describe('formatFieldDateRange', () => {
  const NOV_24_MIDNIGHT_BERLIN = Date.UTC(2026, 10, 23, 23, 0)
  const NOV_28_LAST_MS_BERLIN = Date.UTC(2026, 10, 28, 23, 0) - 1

  beforeEach(() => {
    vi.resetModules()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('writes both days in the site time zone and the shared month and year once', async () => {
    const { formatFieldDateRange } = await load('Europe/Berlin')
    expect(formatFieldDateRange({ from: NOV_24_MIDNIGHT_BERLIN, to: NOV_28_LAST_MS_BERLIN }, 'de-DE', 'date')).toBe(
      '24.–28.11.2026',
    )
    expect(formatFieldDateRange({ from: NOV_24_MIDNIGHT_BERLIN, to: NOV_28_LAST_MS_BERLIN }, 'en-GB', 'date')).toMatch(
      /^24\s?–\s?28 Nov 2026$/,
    )
  })

  it('writes the times of both ends in the site time zone', async () => {
    const { formatFieldDateRange } = await load('Europe/Berlin')
    expect(
      formatFieldDateRange({ from: Date.UTC(2026, 10, 24, 8, 30), to: Date.UTC(2026, 10, 24, 17, 0) }, 'de-DE'),
    ).toMatch(/^24\.11\.2026, 09:30\s?–\s?18:00/)
  })

  it('writes an open end as a dash', async () => {
    const { formatFieldDateRange } = await load('Europe/Berlin')
    expect(formatFieldDateRange({ from: NOV_24_MIDNIGHT_BERLIN, to: null }, 'de-DE', 'date')).toBe('24.11.2026 –')
    expect(formatFieldDateRange({ from: null, to: NOV_28_LAST_MS_BERLIN }, 'de-DE', 'date')).toBe('– 28.11.2026')
  })

  it('writes an end before the start as two dates instead of throwing', async () => {
    const { formatFieldDateRange } = await load('Europe/Berlin')
    expect(formatFieldDateRange({ from: NOV_28_LAST_MS_BERLIN, to: NOV_24_MIDNIGHT_BERLIN }, 'de-DE', 'date')).toBe(
      '28.11.2026 – 24.11.2026',
    )
  })

  it('formats in UTC without a site time zone and takes the zone from its argument', async () => {
    const { formatFieldDateRange } = await load('')
    expect(formatFieldDateRange({ from: NOV_24_MIDNIGHT_BERLIN, to: null }, 'de-DE', 'date')).toBe('23.11.2026 –')
    expect(
      formatFieldDateRange({ from: NOV_24_MIDNIGHT_BERLIN, to: null }, 'de-DE', 'date', undefined, 'Europe/Berlin'),
    ).toBe('24.11.2026 –')
  })

  it('writes the times of day of mode time as stored, whatever the site time zone', async () => {
    const { formatFieldDateRange } = await load('Pacific/Auckland')
    expect(formatFieldDateRange({ from: '09:00', to: '17:30' }, 'de-DE', 'time')).toMatch(/^09:00\s?–\s?17:30/)
    expect(formatFieldDateRange({ from: '09:00', to: null }, 'de-DE', 'time')).toBe('09:00 –')
    expect(formatFieldDateRange({ from: '9:00', to: '25:00' }, 'de-DE', 'time')).toBe('')
    expect(formatFieldDateRange({ from: 1_000, to: null }, 'de-DE', 'time')).toBe('')
  })

  it('gives an empty string for a value without a readable end', async () => {
    const { formatFieldDateRange } = await load('Europe/Berlin')
    for (const value of [
      null,
      undefined,
      1_000,
      '2026-11-24',
      { from: null, to: null },
      { from: 'x', to: Number.NaN },
    ]) {
      expect(formatFieldDateRange(value, 'de-DE')).toBe('')
    }
  })
})

describe('formatFieldTime', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    if (processZone === undefined) delete process.env.TZ
    else process.env.TZ = processZone
  })

  it('writes an HH:mm text in the locale, whatever the site and the process zone are', async () => {
    const { formatFieldTime } = await load('Asia/Tokyo')
    for (const zone of ['UTC', 'America/Los_Angeles', 'Pacific/Auckland']) {
      process.env.TZ = zone
      expect(formatFieldTime('13:30', 'de-DE'), zone).toBe('13:30')
      expect(formatFieldTime('13:30', 'en-US'), zone).toBe('1:30 PM')
      expect(formatFieldTime('00:05', 'en-US'), zone).toBe('12:05 AM')
    }
  })

  it('needs no site time zone', async () => {
    const { formatFieldTime } = await load('')
    expect(formatFieldTime('09:00', 'en-GB')).toBe('09:00')
  })

  it('takes the options of the caller', async () => {
    const { formatFieldTime } = await load('')
    expect(formatFieldTime('13:30', 'en-US', { hour: 'numeric', hour12: false, minute: '2-digit' })).toBe('13:30')
  })

  it('gives an empty string for anything that is not an HH:mm text', async () => {
    const { formatFieldTime } = await load('')
    for (const value of [null, undefined, 930, '9:30', '24:00', '09:60', '09:30:00', '', { from: '09:00' }])
      expect(formatFieldTime(value, 'en'), String(value)).toBe('')
  })

  it('falls back to English for a locale it does not know', async () => {
    const { formatFieldTime } = await load('')
    expect(formatFieldTime('13:30', 'not a locale')).toBe('1:30 PM')
  })
})
