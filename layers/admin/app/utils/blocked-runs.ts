import type { EventsQueueStatus } from '#kestrel-admin/types/api'

/** A run of this process that has gone on past the run limit and holds up the main loop (`lane` is `null`) or a lane. */
export interface BlockedRunLine {
  lane: string | null
  /** The id of the queue row the run belongs to, which `eventsAbandon` takes. */
  id: string
  event: string
  pipeline: string
  startedAt: number
}

/** The queue row of a blocked run, named by its event and, when it has one, its pipeline. */
export type AbandonTarget = Pick<BlockedRunLine, 'id' | 'event' | 'pipeline'>

/** The blocked runs of a queue status: the main loop's first, then one per blocked lane in name order. */
export function blockedRuns(status: EventsQueueStatus): BlockedRunLine[] {
  const lines: BlockedRunLine[] = []
  const main = status.worker.blocked
  if (main)
    lines.push({ lane: null, id: main.id, event: main.event, pipeline: main.pipeline, startedAt: main.startedAt })
  for (const [lane, entry] of Object.entries(status.lanes).sort(([a], [b]) => a.localeCompare(b))) {
    if (entry.blocked)
      lines.push({
        lane,
        id: entry.blocked.id,
        event: entry.blocked.event,
        pipeline: entry.blocked.pipeline,
        startedAt: entry.blocked.startedAt,
      })
  }
  return lines
}
