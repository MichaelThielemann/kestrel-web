import { ref, type Ref } from 'vue'
import type { BulkJob } from '#kestrel-admin/types/api'
import type { Capability } from '#kestrel-admin/types/kestrel'
import { toApiError } from '#kestrel-core/app/utils/api-error'
import { failureDisplay, isAnsweredRefusal } from '../utils/api-failure'
import { isMany, jobRequestFailure, runsAsJob } from '../utils/bulk-jobs'
import { routeFrom } from '../utils/capabilities'
import type { DisplayText } from '../utils/display-text'
import { randomId } from '../utils/random-id'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useBulkJobs, type JobOrigin } from '#kestrel-admin/composables/useBulkJobs'
import { useT } from '#kestrel-admin/composables/useT'

/** An action on the entries of a selection, each with the `updatedAt` it was listed with. */
export interface BulkStart {
  /** The route the schema names for the action; without one it runs entry by entry. */
  route: Capability | undefined
  entries: readonly { id: string, updatedAt: number | null | undefined }[]
  /** How many entries the browser takes at most, entry by entry. */
  mostInTab?: number
  body?: Readonly<Record<string, unknown>>
  query?: Readonly<Record<string, unknown>>
  /** What the result shows of the entries later, when they may be gone. */
  origin?: JobOrigin
}

/** Why a job was not created. */
export interface StartFailure {
  text: DisplayText
  /** The session has ended. */
  signedOut: boolean
  /** The server answered that it does not start the job; otherwise something went wrong. */
  refused: boolean
}

/** The names `ids` go by in a list, with the language to open them in where the start sends none; an entry without a name is left out. */
export function originOf(ids: readonly string[], nameOf: (id: string) => string | undefined, locale?: string): JobOrigin {
  const names = Object.fromEntries(ids.flatMap((id) => { const name = nameOf(id); return name === undefined ? [] : [[id, name]] }))
  return { names, ...(locale === undefined ? {} : { locale }) }
}

/** Starts an action on many entries as a job of the server. */
export function useBulkStart(): {
  /** Whether the action runs as a job; a selection with an entry of unknown version does so only where it is too large for the browser. */
  asJob: (start: BulkStart) => boolean
  /** Whether an action on `count` entries runs in the browser although it takes a while. */
  staysInTab: (route: Capability | undefined, count: number) => boolean
  /** Resolves with whether the job was created; `failure` then says why it was not. */
  start: (start: BulkStart) => Promise<boolean>
  starting: Ref<boolean>
  failure: Ref<StartFailure | null>
} {
  const api = useAdminApi()
  const jobs = useBulkJobs()
  const { t } = useT()
  const threshold = useRuntimeConfig().public.kestrelBulkThreshold
  const starting = ref(false)
  const failure = ref<StartFailure | null>(null)
  let unanswered: { key: string, request: string } | null = null

  const startable = (route: Capability | undefined, count: number): boolean => jobs.available.value && runsAsJob(route, count, threshold)

  function asJob({ route, entries, mostInTab = Infinity }: BulkStart): boolean {
    return startable(route, entries.length) && (entries.length > mostInTab || entries.every((entry) => typeof entry.updatedAt === 'number'))
  }

  const staysInTab = (route: Capability | undefined, count: number): boolean => isMany(count, threshold) && !startable(route, count)

  async function start({ route, entries, body, query, origin }: BulkStart): Promise<boolean> {
    if (route === undefined || starting.value) return false
    const selection = { kind: 'entries', entries: entries.map(({ id, updatedAt }) => ({ id, updatedAt })) }
    const request = JSON.stringify([route.path, selection, body, query])
    const key = unanswered?.request === request ? unanswered.key : randomId()
    unanswered = { key, request }
    starting.value = true
    failure.value = null
    try {
      const job = await api<BulkJob>(routeFrom(route), { body: { requestKey: key, selection, ...(body === undefined ? {} : { body }), ...(query === undefined ? {} : { query }) } })
      unanswered = null
      jobs.note(job, origin)
      return true
    } catch (e) {
      const error = toApiError(e)
      if (error.status >= 400 && error.status < 500) unanswered = null
      failure.value = { text: failureDisplay(t, jobRequestFailure(t, error, t('bulkJob.startFailed'), 'bulkJob.startUnreached.fix'), error), signedOut: error.status === 401, refused: isAnsweredRefusal(error) }
      return false
    } finally {
      starting.value = false
    }
  }

  return { asJob, staysInTab, start, starting, failure }
}
