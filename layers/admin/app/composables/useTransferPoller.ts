import { onMounted, onUnmounted, ref } from 'vue'
import {
  ApiError,
  apiErrorCode,
  apiErrorDetails,
  apiErrorStatus,
  UNREACHED_MESSAGE,
} from '#kestrel-core/app/utils/api-error'
import type { Translate } from '../actions/types'
import { fixOf, messageOf, technicalOf, withMessage, type DisplayText } from '../utils/display-text'
import { sessionExpiredParts } from '../utils/api-failure'
import { isSignedOut } from '../utils/transfer'

const POLL_MS = 1500
const POLL_MAX_MS = 30_000
const READ_LIMIT_MS = 30_000

async function readWithin<T>(request: (signal: AbortSignal) => Promise<T>, leaving: AbortSignal): Promise<T> {
  const control = new AbortController()
  const unanswered = new ApiError(0, UNREACHED_MESSAGE, 'TIMEOUT', false, undefined, undefined, undefined, {
    reached: false,
  })
  const overdue = new Promise<never>((_, reject) =>
    control.signal.addEventListener('abort', () => reject(unanswered), { once: true }),
  )
  const giveUp = () => control.abort()
  const limit = setTimeout(giveUp, READ_LIMIT_MS)
  leaving.addEventListener('abort', giveUp, { once: true })
  if (leaving.aborted) giveUp()
  try {
    return await Promise.race([request(control.signal), overdue])
  } finally {
    clearTimeout(limit)
    leaving.removeEventListener('abort', giveUp)
  }
}

const causeOf = (text: DisplayText): string =>
  JSON.stringify([messageOf(text), fixOf(text), technicalOf(text).filter((part) => part.server)])

/** A transfer job as the poller follows it. */
export interface PolledJob {
  /** The id of the job to read, `null` when there is none. */
  id: () => string | null
  /** Whether the job still runs, so that it is read again. */
  runs: () => boolean
  /** Reads the job, through the poller's `within`, and takes over its state; rejects when it cannot be read. */
  read: () => Promise<void>
  /** What a failed read says. */
  said: (e: unknown) => DisplayText
  /** Called when the server no longer has the job. */
  gone: () => void
  /** Called after a read of a job that does not run. */
  ended: () => void | Promise<void>
  /** Called when the account may not read the job. */
  refuse?: () => void
  /** Whether to wait with the next read, such as while the page is hidden. */
  paused?: () => boolean
}

/** Follows a transfer job while it runs: reads it again after a pause that grows with every failed read, and gives up where the account may not read it. Its `within` sends a request and gives it up as one that got no answer after 30 seconds or once the view is left, whether or not the request heeds the signal. While `signedOut` is true it also reads as soon as the tab is shown again. */
export function useTransferPoller(t: Translate, job: PolledJob) {
  const unreachable = ref<DisplayText | null>(null)
  const reading = ref(false)
  const refused = ref(false)
  const signedOut = ref(false)
  let failures = 0
  let timer: ReturnType<typeof setTimeout> | null = null
  let asking: string | null = null
  let disposed = false
  let asked = 0
  const leaving = new AbortController()

  const within = <T>(request: (signal: AbortSignal) => Promise<T>) => readWithin(request, leaving.signal)

  function stop() {
    if (timer !== null) clearTimeout(timer)
    timer = null
  }

  function answered() {
    failures = 0
    asked = 0
    unreachable.value = null
    refused.value = false
    signedOut.value = false
  }

  function poll() {
    stop()
    if (disposed || refused.value || job.paused?.()) return
    timer = setTimeout(
      () => {
        void tick()
      },
      Math.max(Math.min(POLL_MS * 2 ** failures, POLL_MAX_MS), asked),
    )
  }

  function tell(e: unknown) {
    signedOut.value = isSignedOut(e)
    const said = signedOut.value ? sessionExpiredParts(t) : job.said(e)
    const note =
      refused.value || signedOut.value
        ? said
        : withMessage(said, (message) => `${message} ${t('transfer.error.retrying')}`)
    if (unreachable.value === null || causeOf(unreachable.value) !== causeOf(note)) unreachable.value = note
  }

  async function tick() {
    const id = job.id()
    if (id === null || id === asking) return
    asking = id
    reading.value = true
    try {
      await job.read()
      if (job.id() !== id) return
      answered()
    } catch (e) {
      if (disposed || job.id() !== id) return
      if (apiErrorCode(e) === 'NOT_FOUND') return job.gone()
      failures += 1
      asked = apiErrorStatus(e) === 503 ? (apiErrorDetails(e)?.retryAfterSeconds ?? 0) * 1000 : 0
      refused.value = apiErrorStatus(e) === 403
      if (refused.value) job.refuse?.()
      if (refused.value || failures > 1) tell(e)
    } finally {
      if (asking === id) {
        asking = null
        reading.value = false
      }
    }
    if (job.runs()) poll()
    else await job.ended()
  }

  function readNow(): Promise<void> {
    stop()
    return tick()
  }

  function onShown() {
    if (signedOut.value && !document.hidden) void readNow()
  }

  onMounted(() => document.addEventListener('visibilitychange', onShown, { passive: true }))
  onUnmounted(() => {
    disposed = true
    stop()
    leaving.abort()
    document.removeEventListener('visibilitychange', onShown)
  })

  return { unreachable, reading, refused, signedOut, poll, stop, answered, readNow, within }
}
