import { boot, silentLogger } from '@michaelthielemann/kestrel'
import { describe, expect, it } from 'vitest'
import { isKnownTimeZone } from './time-zone'

async function coreTakes(timezone: string): Promise<boolean> {
  try {
    const kestrel = await boot({
      config: { modules: [], triggers: [], http: null, cron: { timezone } },
      modules: {},
      pipelines: [],
      logger: silentLogger,
    })
    await kestrel.stop()
    return true
  } catch {
    return false
  }
}

describe('isKnownTimeZone', () => {
  it.each(['Europe/Berlin', 'UTC', 'Etc/GMT+1'])('knows %s', (name) => {
    expect(isKnownTimeZone(name)).toBe(true)
  })

  it.each(['', 'Europe/Berln', '+01:00', '-0100', '\u221201:00'])('does not know %j, which names no zone', (name) => {
    expect(isKnownTimeZone(name)).toBe(false)
  })

  it.each(['Europe/Berlin', 'UTC', 'Etc/GMT+1', 'Europe/Berln', '+01:00', '-0100'])(
    'judges %s as the cron triggers of the backend do',
    async (name) => {
      expect(isKnownTimeZone(name)).toBe(await coreTakes(name))
    },
  )
})
