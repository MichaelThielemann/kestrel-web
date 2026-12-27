import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BulkJob } from '#kestrel-admin/types/api'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import { createJobPoll, type JobTrouble } from './bulk-job-poll'

const job = (over: Partial<BulkJob> = {}): BulkJob => ({
  id: 'j1',
  action: 'publish',
  collection: 'pages',
  body: {},
  query: {},
  total: 25,
  done: 10,
  failed: 0,
  open: 15,
  retryable: 0,
  state: 'running',
  ...over,
})
const ended = job({ state: 'finished', done: 25, open: 0, expiresAt: 5 })
const away = () =>
  new ApiError(0, 'Request failed', 'INTERNAL', false, undefined, undefined, undefined, { reached: false })

function poller(answers: (readonly BulkJob[] | Error)[]) {
  const applied: (readonly BulkJob[])[] = []
  const troubles: (JobTrouble | null)[] = []
  const tab = { hidden: false }
  const read = vi.fn(() => {
    const next = answers.length > 1 ? answers.shift() : answers[0]
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next ?? [])
  })
  const poll = createJobPoll({
    read,
    apply: (jobs) => {
      applied.push(jobs)
    },
    trouble: (kind) => {
      troubles.push(kind)
    },
    hidden: () => tab.hidden,
  })
  return { poll, read, applied, troubles, tab }
}

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('the poll of the jobs', () => {
  it('asks every two seconds while a job is under way, and stops once none is', async () => {
    const { poll, read } = poller([[job()], [job({ done: 20, open: 5 })], [ended]])
    await poll.refresh()
    await vi.advanceTimersByTimeAsync(1999)
    expect(read).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(read).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(read).toHaveBeenCalledTimes(3)
    poll.stop()
  })

  it('asks once a minute while every job rests', async () => {
    const { poll, read } = poller([[job({ rests: { code: 'local-start', message: '', fix: '' } })]])
    await poll.refresh()
    await vi.advanceTimersByTimeAsync(59_000)
    expect(read).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1000)
    expect(read).toHaveBeenCalledTimes(2)
    poll.stop()
  })

  it('pauses in a hidden tab and asks at once when the tab is back', async () => {
    const { poll, read, tab } = poller([[job()]])
    await poll.refresh()
    tab.hidden = true
    poll.wake()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(read).toHaveBeenCalledTimes(1)
    tab.hidden = false
    poll.wake()
    expect(read).toHaveBeenCalledTimes(2)
    poll.stop()
  })

  it('does not ask again on return when nothing was under way', async () => {
    const { poll, read } = poller([[]])
    await poll.refresh()
    poll.wake()
    expect(read).toHaveBeenCalledTimes(1)
    poll.stop()
  })

  it('says the server is away after the third failure in a row, asks less and less often, and takes it back', async () => {
    const { poll, read, troubles } = poller([
      [job()],
      away(),
      away(),
      away(),
      away(),
      away(),
      away(),
      away(),
      away(),
      [job()],
    ])
    await poll.refresh()
    await vi.advanceTimersByTimeAsync(2000)
    expect(troubles).toEqual([null])
    await vi.advanceTimersByTimeAsync(2000 + 4000)
    expect(troubles).toEqual([null, 'away'])
    expect(read).toHaveBeenCalledTimes(4)
    await vi.advanceTimersByTimeAsync(8000 + 16_000 + 30_000)
    expect(read).toHaveBeenCalledTimes(7)
    await vi.advanceTimersByTimeAsync(30_000 * 3)
    expect(troubles.at(-1)).toBeNull()
    poll.stop()
  })

  it('tells an error the server answers with from a server that does not answer', async () => {
    const broken = () => new ApiError(500, 'boom', 'INTERNAL')
    const { poll, troubles } = poller([broken(), broken(), broken(), away(), broken()])
    await poll.refresh()
    await vi.advanceTimersByTimeAsync(2000 + 4000)
    expect(troubles).toEqual(['failing'])
    await vi.advanceTimersByTimeAsync(8000 + 16_000)
    expect(troubles).toEqual(['failing', 'away', 'failing'])
    poll.stop()
  })

  it('stops when the session has ended, and asks once more when the person comes back', async () => {
    const { poll, read, troubles } = poller([[job()], new ApiError(401, 'no', 'UNAUTHENTICATED'), [job()]])
    await poll.refresh()
    await vi.advanceTimersByTimeAsync(2000)
    expect(troubles.at(-1)).toBe('signedOut')
    await vi.advanceTimersByTimeAsync(60_000)
    expect(read).toHaveBeenCalledTimes(2)
    poll.wake()
    await vi.advanceTimersByTimeAsync(0)
    expect(troubles.at(-1)).toBeNull()
    poll.stop()
  })

  it.each([403, 404])('gives up on a %i, which another try does not change', async (status) => {
    const { poll, read, applied } = poller([new ApiError(status, 'no', status === 403 ? 'FORBIDDEN' : 'NOT_FOUND')])
    await poll.refresh()
    await vi.advanceTimersByTimeAsync(300_000)
    expect(read).toHaveBeenCalledTimes(1)
    expect(applied).toEqual([[]])
    poll.stop()
  })

  it('drops an answer asked for before the state changed here', async () => {
    let answer: (jobs: readonly BulkJob[]) => void = () => undefined
    const applied: (readonly BulkJob[])[] = []
    const poll = createJobPoll({
      read: () =>
        new Promise((resolve) => {
          answer = resolve
        }),
      apply: (jobs) => {
        applied.push(jobs)
      },
      trouble: () => undefined,
      hidden: () => false,
    })
    void poll.refresh()
    const late = answer
    poll.changed()
    late([job()])
    await vi.advanceTimersByTimeAsync(0)
    expect(applied).toEqual([])
    await vi.advanceTimersByTimeAsync(1000)
    answer([ended])
    await vi.advanceTimersByTimeAsync(0)
    expect(applied).toEqual([[ended]])
    poll.stop()
  })

  it('asks nothing after it was stopped', async () => {
    const { poll, read } = poller([[job()]])
    await poll.refresh()
    poll.stop()
    poll.changed()
    poll.wake()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(read).toHaveBeenCalledTimes(1)
  })
})
