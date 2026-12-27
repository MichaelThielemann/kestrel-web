import { isKestrelBootError, type Kestrel, type Logger } from '@michaelthielemann/kestrel'
import type { ProbeDetails } from './probe-details'

export type KestrelState = 'booting' | 'ready' | 'failed'

export interface KestrelStatus {
  state: KestrelState
  error?: string
}

export interface BootFailure {
  statusCode: number
  statusMessage: string
  data: KestrelStatus
}

export const BOOT_FAILED_MESSAGE = 'Kestrel failed to boot'

/** The 503 every route answers while the instance is booting or failed; under `probeDetails: "admin"` its data carries the state alone. */
export function bootFailure(status: KestrelStatus, details: ProbeDetails = 'all'): BootFailure {
  return {
    statusCode: 503,
    statusMessage: BOOT_FAILED_MESSAGE,
    data: details === 'all' ? status : { state: status.state },
  }
}

const FAILED_BOOT_STOP_MS = 2000
const FAILED_BOOT_STOP_LIMIT_MS = 3000

/**
 * Stops an instance that booted but failed a later check, so its triggers, database connection and instance lock are
 * released. It waits at most `limitMs` (3 s by default) and gives running work `FAILED_BOOT_STOP_MS` to finish, so a
 * stop that hangs never keeps the failure from being recorded. A failing or late stop is logged and never replaces
 * the failure that led here.
 */
export async function stopAfterFailedBoot(
  kestrel: Pick<Kestrel, 'stop'>,
  logger: Pick<Logger, 'error'>,
  limitMs = FAILED_BOOT_STOP_LIMIT_MS,
): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const stopping = Promise.resolve()
    .then(() => kestrel.stop({ timeoutMs: Math.min(FAILED_BOOT_STOP_MS, limitMs) }))
    .then(
      () => 'stopped' as const,
      (err: unknown) => {
        logger.error('kestrel failed to stop after a failed boot', {
          reason: err instanceof Error ? err.message : String(err),
        })
        return 'failed' as const
      },
    )
  const limit = new Promise<'timeout'>((resolve) => {
    timer = setTimeout(() => resolve('timeout'), limitMs)
  })
  try {
    if ((await Promise.race([stopping, limit])) === 'timeout')
      logger.error('kestrel did not stop within the limit after a failed boot', { limitMs })
  } finally {
    clearTimeout(timer)
  }
}

export interface BootBannerInput {
  module: string
  reason: string
  code?: string
  /** A development server may find the process it replaces still holding the lock during a restart. */
  dev?: boolean
}

export interface BootReportOptions {
  logger: Pick<Logger, 'error'>
  /** In development the server keeps running and answers 503; otherwise the process exits with 1. */
  dev: boolean
  exit: (code: number) => void
}

const RULE = '================================================================'
const INSTANCE_LOCKED = 'instance-locked'
const NAMED_VARIABLE = /\((NUXT_[A-Z_]+)\)/
const LOCK_HOLDER = /host "([^"]*)", pid (\d+)/
const LOCK_NOT_TAKEN = 'could not take the instance lock'
const LOCK_UNRECORDED = 'that has not recorded its host and PID'
const LOCK_UNUSABLE = 'cannot be used as a lock'
const LOCK_OF_KESTREL_6 = 'of Kestrel 6'
const STOP_OR_OPT_OUT =
  '  stop it and restart the server, or set allowConcurrentProcesses: true to run several processes on one database on purpose'

const DEV_OVERLAP =
  '  a restart of the development server can overlap the process it replaces; if that process has just exited, restart once more'

function lockHintLines(reason: string, dev: boolean): string[] {
  const holder = LOCK_HOLDER.exec(reason)
  const named = holder === null ? '' : `host "${holder[1] ?? ''}", pid ${holder[2] ?? ''}`
  if (reason.includes(LOCK_NOT_TAKEN)) {
    return ['  another process is taking or holding the lock; retry by restarting the server once it has settled']
  }
  if (reason.includes(LOCK_UNUSABLE)) {
    return [
      '  the lock file is not a lock this server can use; if no process uses the database, delete it and its .info file named above and restart the server',
    ]
  }
  if (reason.includes(LOCK_OF_KESTREL_6)) {
    return [
      '  a process of Kestrel 6 holds this database and does not see the lock of this version; stop it, or delete the lock file named above once no process uses the database',
    ]
  }
  if (holder !== null)
    return [`  another process is running on this database: ${named}`, STOP_OR_OPT_OUT, ...(dev ? [DEV_OVERLAP] : [])]
  if (reason.includes(LOCK_UNRECORDED))
    return ['  another process holds this database; the lock names no host or PID', STOP_OR_OPT_OUT]
  return ['  another process is taking or holding the lock; see the reason above']
}

function hintLines(input: BootBannerInput): string[] {
  if (input.code !== INSTANCE_LOCKED)
    return [`  fix ${NAMED_VARIABLE.exec(input.reason)?.[1] ?? 'kestrel.config.ts'} and restart`]
  return lockHintLines(input.reason, input.dev === true)
}

/** The lines of the boot-failure banner; a reason that names an environment variable in brackets points to that variable, any other to the config file, and an instance lock held by another process names that process's host and PID. */
export function bootBanner(input: BootBannerInput): string[] {
  return [
    RULE,
    '  KESTREL FAILED TO BOOT',
    `  module: ${input.module}`,
    `  reason: ${input.reason}`,
    ...hintLines(input),
    RULE,
  ]
}

/** Logs the banner for a boot failure and, outside development, ends the process with exit code 1. Returns the message the status carries. */
export function reportBootFailure(err: unknown, options: BootReportOptions): string {
  const message = err instanceof Error ? err.message : String(err)
  const boot = isKestrelBootError(err) ? err : undefined
  const module = boot?.module ?? 'kestrel'
  const reason = boot?.reason ?? message
  options.logger.error('kestrel failed to boot', { module, reason })
  for (const line of bootBanner({ module, reason, code: boot?.code, dev: options.dev })) options.logger.error(line)
  if (!options.dev) options.exit(1)
  return message
}
