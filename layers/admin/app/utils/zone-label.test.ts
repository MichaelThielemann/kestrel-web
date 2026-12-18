import { describe, expect, it } from 'vitest'
import { zoneLabel } from './zone-label'

describe('zoneLabel', () => {
  it('names the zone with the offset that applies on the given day', () => {
    expect(zoneLabel('Europe/Berlin', new Date(Date.UTC(2026, 0, 15)))).toBe('Europe/Berlin (UTC+1)')
    expect(zoneLabel('Europe/Berlin', new Date(Date.UTC(2026, 6, 15)))).toBe('Europe/Berlin (UTC+2)')
    expect(zoneLabel('America/New_York', new Date(Date.UTC(2026, 0, 15)))).toBe('America/New_York (UTC−5)')
    expect(zoneLabel('UTC', new Date(Date.UTC(2026, 0, 15)))).toBe('UTC (UTC±0)')
    expect(zoneLabel('Asia/Kolkata', new Date(Date.UTC(2026, 0, 15)))).toBe('Asia/Kolkata (UTC+5:30)')
  })

  it('falls back to the bare name for a zone the runtime does not know', () => {
    expect(zoneLabel('Mars/Olympus_Mons', new Date(0))).toBe('Mars/Olympus_Mons')
  })
})
