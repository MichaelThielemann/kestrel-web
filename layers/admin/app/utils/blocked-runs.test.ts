import { describe, expect, it } from 'vitest'
import type { EventsQueueStatus } from '#kestrel-admin/types/api'
import { blockedRuns } from './blocked-runs'

const status = (over: Partial<EventsQueueStatus>): EventsQueueStatus => ({
  pending: 0,
  running: 0,
  dead: 0,
  done24h: 0,
  oldestPendingAt: null,
  worker: { running: true, lastTickAt: null, blocked: null },
  lanes: {},
  ...over,
})

describe('blockedRuns', () => {
  it('lists nothing while no run is blocked', () => {
    expect(
      blockedRuns(status({ lanes: { slow: { pending: 0, running: 0, oldestPendingAt: null, blocked: null } } })),
    ).toEqual([])
  })

  it('lists the main loop first, then the lanes in name order', () => {
    const run = (event: string) => ({ id: event, event, pipeline: 'p', startedAt: 1 })
    const lane = (event: string) => ({ pending: 1, running: 1, oldestPendingAt: null, blocked: run(event) })
    expect(
      blockedRuns(
        status({
          worker: { running: true, lastTickAt: null, blocked: run('main.event') },
          lanes: { zeta: lane('z'), alpha: lane('a') },
        }),
      ).map((entry) => [entry.lane, entry.event]),
    ).toEqual([
      [null, 'main.event'],
      ['alpha', 'a'],
      ['zeta', 'z'],
    ])
  })

  it('carries the id of the queue row each run belongs to', () => {
    const blocked = { id: 'row-7', event: 'page.saved', pipeline: 'p', startedAt: 1 }
    expect(
      blockedRuns(status({ worker: { running: true, lastTickAt: null, blocked } })).map((entry) => entry.id),
    ).toEqual(['row-7'])
  })
})
