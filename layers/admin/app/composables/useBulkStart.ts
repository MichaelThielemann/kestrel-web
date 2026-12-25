import { ref, type Ref } from 'vue'
import type { BulkJob } from '#kestrel-admin/types/api'
import type { AdminCollection } from '#kestrel-admin/types/kestrel'
import { apiErrorReached, apiErrorStatus } from '#kestrel-core/app/utils/api-error'
import { apiErrorDisplay, isAnsweredRefusal } from '../utils/api-failure'
import { runsAsJob } from '../utils/bulk-jobs'
import { routeFrom } from '../utils/capabilities'
import { partsOf, type DisplayText } from '../utils/display-text'
import { randomId } from '../utils/random-id'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useBulkJobs, type JobOrigin } from '#kestrel-admin/composables/useBulkJobs'
import { useT } from '#kestrel-admin/composables/useT'

/** An action on the entries of a selection, each with the `updatedAt` it was listed with. */
export interface BulkStart {
  /** The key of the action in `collections[].bulk`. */
  action: string
  entries: readonly { id: string, updatedAt: number | null | undefined }[]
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
export function useBulkStart(collection: () => AdminCollection | undefined): {
  /** Whether the action runs as a job; a selection with an entry of unknown version does not. */
  asJob: (start: BulkStart) => boolean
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

  function asJob({ action, entries }: BulkStart): boolean {
    const def = collection()
    return def !== undefined && jobs.available.value && runsAsJob(def, action, entries.length, threshold) && entries.every((entry) => typeof entry.updatedAt === 'number')
  }

  async function start({ action, entries, body, query, origin }: BulkStart): Promise<boolean> {
    const route = collection()?.bulk?.[action]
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
      const status = apiErrorStatus(e)
      if (status >= 400 && status < 500) unanswered = null
      const text = partsOf(apiErrorDisplay(t, e, t('bulkJob.startFailed')))
      failure.value = { text: !apiErrorReached(e) && text.fix === undefined ? { ...text, fix: t('bulkJob.startUnreached.fix') } : text, signedOut: status === 401, refused: isAnsweredRefusal({ status, reached: apiErrorReached(e) }) }
      return false
    } finally {
      starting.value = false
    }
  }

  return { asJob, start, starting, failure }
}
