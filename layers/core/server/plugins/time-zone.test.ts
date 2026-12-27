import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type Plugin = () => void

const consumer = vi.hoisted(() => {
  const state: {
    contentTypes: Record<string, unknown>
    collectionsUi: Record<string, unknown>
    blockFields: string[]
  } = { contentTypes: {}, collectionsUi: {}, blockFields: [] }
  return state
})

vi.mock('#kestrel/field-types', () => ({ default: {} }))
vi.mock('#kestrel/zone-fields', () => ({
  get siteZoneBlockFields() {
    return consumer.blockFields
  },
}))
vi.mock('~~/shared/collections-ui', () => ({
  get default() {
    return consumer.collectionsUi
  },
}))
vi.mock('~~/shared/model', () => ({
  get contentTypes() {
    return consumer.contentTypes
  },
}))

function isPlugin(value: unknown): value is Plugin {
  return typeof value === 'function'
}

async function start(kestrelTimeZone: unknown): Promise<void> {
  vi.stubGlobal('useRuntimeConfig', () => ({ public: { kestrelTimeZone } }))
  const module = await import('./time-zone')
  if (!isPlugin(module.default)) throw new Error('the plugin does not export a function')
  module.default()
}

describe('time zone plugin', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.stubGlobal('defineNitroPlugin', (plugin: Plugin) => plugin)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    consumer.contentTypes = {}
    consumer.collectionsUi = {}
    consumer.blockFields = []
  })

  it('starts without a time zone', async () => {
    for (const value of ['', '  ', undefined, null]) await expect(start(value), String(value)).resolves.toBeUndefined()
  })

  it('starts without a time zone when only ranges of times and no dates are declared', async () => {
    consumer.contentTypes = { events: { kind: 'multi', fields: { title: 'text', hours: 'dateRange' } } }
    consumer.collectionsUi = { events: { fieldOverrides: { hours: { options: { mode: 'time' } } } } }
    await expect(start('')).resolves.toBeUndefined()
  })

  it('stops the start without a time zone when a collection or a block reads dates in it, and names the key, the variable and the fields', async () => {
    consumer.contentTypes = {
      events: { kind: 'multi', fields: { title: 'text', starts: 'date', period: 'dateRange' } },
    }
    consumer.blockFields = ['event.period']
    await expect(start('')).rejects.toThrow(
      'time zone: public.kestrelTimeZone (NUXT_PUBLIC_KESTREL_TIME_ZONE) must name the site time zone, an IANA name such as "Europe/Berlin", because these fields read and write dates in it: events.starts, events.period, block event.period',
    )
  })

  it('stops the start without a time zone when only a block reads dates in it', async () => {
    consumer.blockFields = ['event.period']
    await expect(start(undefined)).rejects.toThrow('these fields read and write dates in it: block event.period')
  })

  it('starts without a time zone when every date field takes its zone from a required zone field', async () => {
    consumer.contentTypes = {
      events: {
        kind: 'multi',
        fields: { starts: 'date', period: 'dateRange', zone: { type: 'timeZone', required: true } },
      },
    }
    consumer.collectionsUi = {
      events: {
        fieldOverrides: { starts: { options: { zoneField: 'zone' } }, period: { options: { zoneField: 'zone' } } },
      },
    }
    await expect(start('')).resolves.toBeUndefined()
  })

  it('still stops the start without a time zone when the zone field of a date field is optional, since null means the site zone', async () => {
    consumer.contentTypes = { events: { kind: 'multi', fields: { starts: 'date', zone: { type: 'timeZone' } } } }
    consumer.collectionsUi = { events: { fieldOverrides: { starts: { options: { zoneField: 'zone' } } } } }
    await expect(start('')).rejects.toThrow('because these fields read and write dates in it: events.starts')
  })

  it('starts with a time zone when fields read dates in it', async () => {
    consumer.contentTypes = { events: { kind: 'multi', fields: { starts: 'date' } } }
    consumer.blockFields = ['event.period']
    await expect(start('Europe/Berlin')).resolves.toBeUndefined()
  })

  it('starts with a time zone the server knows', async () => {
    for (const value of ['Europe/Berlin', 'UTC', 'America/New_York', ' Asia/Tokyo '])
      await expect(start(value), value).resolves.toBeUndefined()
  })

  it('stops the start on a name the server does not know and names the key, the variable and the value', async () => {
    for (const value of ['Europe/Berln', 'CET+1', 123, '+01:00']) {
      vi.resetModules()
      await expect(start(value), String(value)).rejects.toThrow(
        `time zone: public.kestrelTimeZone (NUXT_PUBLIC_KESTREL_TIME_ZONE) must be an IANA time zone name such as "Europe/Berlin", got ${JSON.stringify(value)}`,
      )
    }
  })
})
