import { describe, expect, it } from 'vitest'
import { layerBootInput } from './boot-input'

const source = {
  config: { modules: [] },
  modules: {},
  pipelines: [],
  bundledSchemas: { mode: 'none' as const, schemas: {} },
}

describe('layerBootInput cron time zone', () => {
  it('reads the schedules in the site time zone', () => {
    expect(layerBootInput({ ...source, timeZone: 'Europe/Berlin' }).config.cron).toEqual({ timezone: 'Europe/Berlin' })
  })

  it('keeps the zone the config of the project names', () => {
    const config = { modules: [], cron: { timezone: 'UTC' } }
    expect(layerBootInput({ ...source, config, timeZone: 'Europe/Berlin' }).config.cron).toEqual({ timezone: 'UTC' })
  })

  it('sets the site time zone beside an empty cron entry of the project', () => {
    expect(
      layerBootInput({ ...source, config: { modules: [], cron: {} }, timeZone: 'Europe/Berlin' }).config.cron,
    ).toEqual({ timezone: 'Europe/Berlin' })
  })

  it.each([undefined, '', 'Europe/Berln', '+01:00', '\u221201:00'])(
    'leaves the zone of the process without a site zone name (%j)',
    (timeZone) => {
      expect(layerBootInput({ ...source, ...(timeZone === undefined ? {} : { timeZone }) }).config.cron).toBeUndefined()
    },
  )
})
