/** A time zone as `Europe/Berlin (UTC+1)`, with the offset that applies at `at`; the bare name when the runtime cannot tell the offset. */
export function zoneLabel(zone: string, at: Date): string {
  try {
    const part = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'shortOffset' })
      .formatToParts(at)
      .find((p) => p.type === 'timeZoneName')?.value
    if (!part) return zone
    const raw = part.replace(/^GMT/, '')
    const offset = raw === '' || /^[+-]0$/.test(raw) ? '±0' : raw.replace('-', '−')
    return `${zone} (UTC${offset})`
  } catch {
    return zone
  }
}
