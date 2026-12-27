import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { KestrelBootError } from '@michaelthielemann/kestrel'
import { BOOT_FAILED_MESSAGE, bootBanner, bootFailure, reportBootFailure, stopAfterFailedBoot } from './boot-failure'

describe('bootFailure', () => {
  it('answers 503 with the state and the reason as data', () => {
    expect(bootFailure({ state: 'failed', error: 'persistence is unreachable' })).toEqual({
      statusCode: 503,
      statusMessage: BOOT_FAILED_MESSAGE,
      data: { state: 'failed', error: 'persistence is unreachable' },
    })
  })

  it('carries a state without a reason unchanged', () => {
    expect(bootFailure({ state: 'booting' }).data).toEqual({ state: 'booting' })
  })

  it('keeps the reason with probeDetails all', () => {
    expect(bootFailure({ state: 'failed', error: 'persistence is unreachable' }, 'all').data).toEqual({
      state: 'failed',
      error: 'persistence is unreachable',
    })
  })

  it('carries the state alone with probeDetails admin, so no module name or path reaches the caller', () => {
    const failure = bootFailure(
      { state: 'failed', error: 'persistence/sqlite: /srv/app/data/kestrel.db is in use by another process' },
      'admin',
    )
    expect(failure).toEqual({ statusCode: 503, statusMessage: BOOT_FAILED_MESSAGE, data: { state: 'failed' } })
  })
})

const LOCKED_REASON =
  '/srv/app/data/kestrel.db is in use by another process: host "web-1", pid 4242, started 2026-11-14T08:00:00.000Z (lock file /srv/app/data/kestrel.db.instance-lock). Stop that process, or set allowConcurrentProcesses: true to run several processes on this database on purpose.'

function recordingLogger() {
  const lines: string[] = []
  return { lines, logger: { error: (line: string) => void lines.push(line) } }
}

describe('bootBanner', () => {
  it('tells a configuration failure to fix the config and restart', () => {
    const lines = bootBanner({ module: 'authz/roles', reason: 'no roles', code: 'invalid-module-config' })
    expect(lines).toContain('  module: authz/roles')
    expect(lines).toContain('  reason: no roles')
    expect(lines).toContain('  fix kestrel.config.ts and restart')
  })

  it('points to the environment variable a reason names instead of the config file', () => {
    const lines = bootBanner({
      module: 'kestrel',
      reason: 'limits: maxBufferedBodyBytes (NUXT_KESTREL_LIMITS_MAX_BUFFERED_BODY_BYTES) has no room for one upload',
    })
    expect(lines).toContain('  fix NUXT_KESTREL_LIMITS_MAX_BUFFERED_BODY_BYTES and restart')
    expect(lines.join('\n')).not.toContain('kestrel.config.ts')
  })

  it('names the running process with host and PID for an instance lock held by another process', () => {
    const lines = bootBanner({ module: 'persistence/sqlite', reason: LOCKED_REASON, code: 'instance-locked' })
    expect(lines).toContain('  another process is running on this database: host "web-1", pid 4242')
    expect(lines).toContain(
      '  stop it and restart the server, or set allowConcurrentProcesses: true to run several processes on one database on purpose',
    )
    expect(lines.join('\n')).not.toContain('fix kestrel.config.ts')
  })

  it('tells a heartbeat lock file of Kestrel 6 to stop that process or to delete the file once nothing uses the database', () => {
    const reason =
      '/srv/app/data/kestrel.db is in use by a process of Kestrel 6: host "web-1", pid 4242, started 2026-11-14T08:00:00.000Z, last heartbeat 2026-11-14T08:05:00.000Z (lock file /srv/app/data/kestrel.db.instance); the file counts as abandoned from 2026-11-14T08:06:00.000Z if no further heartbeat follows. A process of Kestrel 6 does not see the lock of this version: stop it, or delete /srv/app/data/kestrel.db.instance once no process uses the database.'
    const text = bootBanner({ module: 'persistence/sqlite', reason, code: 'instance-locked' })
      .filter((line) => !line.startsWith('  reason:'))
      .join('\n')
    expect(text).toContain(
      'a process of Kestrel 6 holds this database and does not see the lock of this version; stop it',
    )
    expect(text).toContain('delete the lock file named above once no process uses the database')
    expect(text).not.toContain('is running on this database')
    expect(text).not.toContain('allowConcurrentProcesses')
  })

  it('points a development restart that overlaps the old process to restarting once more', () => {
    const dev = bootBanner({
      module: 'persistence/sqlite',
      reason: LOCKED_REASON,
      code: 'instance-locked',
      dev: true,
    }).join('\n')
    expect(dev).toContain(
      'a restart of the development server can overlap the process it replaces; if that process has just exited, restart once more',
    )
    expect(dev).toContain('another process is running on this database: host "web-1", pid 4242')
    const production = bootBanner({
      module: 'persistence/sqlite',
      reason: LOCKED_REASON,
      code: 'instance-locked',
      dev: false,
    }).join('\n')
    expect(production).not.toContain('development server')
  })

  it('falls back to a general hint when the lock holder recorded no host and PID', () => {
    const reason =
      '/srv/app/data/kestrel.db is in use by another process that has not recorded its host and PID (lock file /srv/app/data/kestrel.db.instance-lock). Stop that process, or set allowConcurrentProcesses: true to run several processes on this database on purpose.'
    const lines = bootBanner({ module: 'persistence/sqlite', reason, code: 'instance-locked' })
    expect(lines).toContain('  another process holds this database; the lock names no host or PID')
    expect(lines.join('\n')).toContain('stop it and restart the server')
    expect(lines.join('\n')).not.toContain('pid')
  })
})

describe('bootBanner for an instance lock that could not be taken', () => {
  const LOCK = '/srv/app/data/kestrel.db.instance-lock'
  const CHURN = `/srv/app/data/kestrel.db: could not take the instance lock ${LOCK} because other processes kept replacing it; retry once they have settled`
  const UNUSABLE = `/srv/app/data/kestrel.db: the instance lock file ${LOCK} cannot be used as a lock (file is not a database). If no process uses the database, delete ${LOCK} and ${LOCK}.info; the next start creates them anew.`

  function banner(reason: string): string {
    return bootBanner({ module: 'persistence/sqlite', reason, code: 'instance-locked' }).join('\n')
  }

  it('asks to retry when other processes kept replacing the lock, without a claim about the lock file or an opt-out', () => {
    const text = banner(CHURN)
    expect(text).toContain(
      '  another process is taking or holding the lock; retry by restarting the server once it has settled',
    )
    expect(text).not.toContain('names no host or PID')
    expect(text).not.toContain('stop it')
    expect(text).not.toContain('allowConcurrentProcesses')
    expect(text).not.toContain('fix kestrel.config.ts')
  })

  it('tells an unusable lock file to be deleted when no process uses the database, without an opt-out', () => {
    const text = banner(UNUSABLE)
    expect(text).toContain(
      'the lock file is not a lock this server can use; if no process uses the database, delete it and its .info file named above',
    )
    expect(text).not.toContain('is running on this database')
    expect(text).not.toContain('allowConcurrentProcesses')
  })

  it('says nothing about the lock file for an unrecognised reason and gives no opt-out', () => {
    const text = banner('something else about the lock')
    expect(text).toContain('  another process is taking or holding the lock; see the reason above')
    expect(text).not.toContain('names no host or PID')
    expect(text).not.toContain('allowConcurrentProcesses')
  })
})

describe('reportBootFailure', () => {
  it('logs the banner and exits with 1 in production', () => {
    const { lines, logger } = recordingLogger()
    const exits: number[] = []
    const message = reportBootFailure(new KestrelBootError('persistence/sqlite', LOCKED_REASON, 'instance-locked'), {
      logger,
      dev: false,
      exit: (code) => exits.push(code),
    })
    expect(exits).toEqual([1])
    expect(message).toBe(`[persistence/sqlite] ${LOCKED_REASON}`)
    expect(lines.some((line) => line.includes('host "web-1", pid 4242'))).toBe(true)
  })

  it('keeps the process running in development', () => {
    const { logger } = recordingLogger()
    const exits: number[] = []
    reportBootFailure(new KestrelBootError('persistence/sqlite', LOCKED_REASON, 'instance-locked'), {
      logger,
      dev: true,
      exit: (code) => exits.push(code),
    })
    expect(exits).toEqual([])
  })

  it('treats a plain error as a failure of kestrel itself', () => {
    const { lines, logger } = recordingLogger()
    const message = reportBootFailure(new Error('boom'), { logger, dev: true, exit: () => {} })
    expect(message).toBe('boom')
    expect(lines).toContain('  module: kestrel')
    expect(lines).toContain('  fix kestrel.config.ts and restart')
  })

  it('names the lock holder for an instance lock error that comes from another copy of kestrel', () => {
    const { lines, logger } = recordingLogger()
    const foreign = new Error(`[persistence/sqlite] ${LOCKED_REASON}`)
    Object.assign(foreign, { module: 'persistence/sqlite', reason: LOCKED_REASON, code: 'instance-locked' })
    Object.defineProperty(foreign, Symbol.for('kestrel.bootError'), { value: true })
    reportBootFailure(foreign, { logger, dev: true, exit: () => {} })
    expect(lines).toContain('  another process is running on this database: host "web-1", pid 4242')
  })

  it('adds the development restart hint only when the server runs in development', () => {
    const dev = recordingLogger()
    reportBootFailure(new KestrelBootError('persistence/sqlite', LOCKED_REASON, 'instance-locked'), {
      logger: dev.logger,
      dev: true,
      exit: () => {},
    })
    expect(dev.lines.join('\n')).toContain('development server')
    const prod = recordingLogger()
    reportBootFailure(new KestrelBootError('persistence/sqlite', LOCKED_REASON, 'instance-locked'), {
      logger: prod.logger,
      dev: false,
      exit: () => {},
    })
    expect(prod.lines.join('\n')).not.toContain('development server')
  })
})

describe('stopAfterFailedBoot', () => {
  it('stops the instance with a short deadline and logs nothing when it stops', async () => {
    const stop = vi.fn((_options?: { timeoutMs?: number }) => Promise.resolve({ drained: true }))
    const error = vi.fn()
    await stopAfterFailedBoot({ stop }, { error })
    expect(stop).toHaveBeenCalledTimes(1)
    const timeoutMs = stop.mock.calls[0]?.[0]?.timeoutMs ?? 0
    expect(timeoutMs).toBeGreaterThan(0)
    expect(timeoutMs).toBeLessThanOrEqual(5000)
    expect(error).not.toHaveBeenCalled()
  })

  it('logs the reason and returns when stop fails', async () => {
    const error = vi.fn()
    await stopAfterFailedBoot({ stop: () => Promise.reject(new Error('the teardown failed')) }, { error })
    expect(error).toHaveBeenCalledWith(expect.any(String), { reason: 'the teardown failed' })
  })

  it('gives a stop that hangs a deadline of two seconds and waits three', async () => {
    vi.useFakeTimers()
    onTestFinished(() => {
      vi.useRealTimers()
    })
    const stop = vi.fn((_options?: { timeoutMs?: number }) => new Promise<never>(() => undefined))
    const error = vi.fn()
    const stopped = stopAfterFailedBoot({ stop }, { error })
    await vi.advanceTimersByTimeAsync(2999)
    expect(error).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    await stopped
    expect(stop).toHaveBeenCalledWith({ timeoutMs: 2000 })
    expect(error).toHaveBeenCalledTimes(1)
  })

  it('logs and returns once the limit passes while stop is still running', async () => {
    const error = vi.fn()
    const started = Date.now()
    await stopAfterFailedBoot({ stop: () => new Promise(() => undefined) }, { error }, 30)
    expect(Date.now() - started).toBeLessThan(2000)
    expect(error).toHaveBeenCalledTimes(1)
    expect(String(error.mock.calls[0]?.[0])).toContain('did not stop')
  })
})
