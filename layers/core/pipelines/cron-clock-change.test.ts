import { describe, expect, it } from 'vitest'
import { goldenCases } from './__fixtures__/golden-cases'
import { canonicalTriggers } from './triggers'

const YEAR = 2027
const DAY = 86_400_000

const all = [
  ...canonicalTriggers.map((entry) => entry.trigger),
  ...goldenCases.flatMap((goldenCase) => goldenCase.preset().triggers),
]
const daily = [
  ...new Map(
    all.flatMap((trigger) => {
      if (!('cron' in trigger)) return []
      const [minute = '', hour = '', ...days] = trigger.cron.split(' ')
      if (!/^\d+$/.test(minute) || !/^\d+$/.test(hour) || days.join(' ') !== '* * *') return []
      return [[trigger.pipeline, { pipeline: trigger.pipeline, at: Number(hour) * 60 + Number(minute) }] as const]
    }),
  ).values(),
].sort((a, b) => a.at - b.at)

function changes(zone: string): Array<[number, number]> {
  const format = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
  })
  const offset = (time: number): number => {
    const part = new Map(format.formatToParts(time).map(({ type, value }) => [type, Number(value)]))
    return (
      (Date.UTC(part.get('year')!, part.get('month')! - 1, part.get('day'), part.get('hour'), part.get('minute')) -
        time) /
      60_000
    )
  }
  const found: Array<[number, number]> = []
  for (let day = Date.UTC(YEAR, 0, 1); day < Date.UTC(YEAR + 1, 0, 1); day += DAY) {
    const before = offset(day)
    const after = offset(day + DAY)
    if (before === after) continue
    let [low, high] = [day, day + DAY]
    while (high - low > 60_000) {
      const middle = low + Math.floor((high - low) / 120_000) * 60_000
      if (offset(middle) === before) low = middle
      else high = middle
    }
    const wall = (((high / 60_000 + before) % 1440) + 1440) % 1440
    found.push([Math.min(wall, wall + after - before), Math.max(wall, wall + after - before)])
  }
  return found
}

describe('the daily schedules of the preset', () => {
  it('run in the hour 4, in their order', () => {
    expect(
      daily.map(({ pipeline, at }) => `${Math.floor(at / 60)}:${String(at % 60).padStart(2, '0')} ${pipeline}`),
    ).toEqual([
      '4:00 checkLinks',
      '4:05 scanReferences',
      '4:15 pruneRevisions',
      '4:20 pruneInbox',
      '4:30 reconcileMedia',
      '4:45 syncPublicMedia',
      '4:45 pruneAudit',
      '4:50 purgeExpiredMedia',
      '4:55 purgeExpiredTrash',
      '4:58 purgeEvents',
    ])
  })

  it('are neither skipped nor repeated by a clock change in any zone of the runtime', () => {
    const hit = Intl.supportedValuesOf('timeZone').flatMap((zone) =>
      changes(zone).flatMap(([from, to]) =>
        daily.filter(({ at }) => at >= from && at < to).map(({ pipeline }) => `${zone}: ${pipeline}`),
      ),
    )
    expect([...new Set(hit)]).toEqual([])
  }, 30_000)
})
