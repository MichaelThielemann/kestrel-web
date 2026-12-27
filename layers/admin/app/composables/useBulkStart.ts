import { ref, shallowRef, type Ref } from 'vue'
import type { BulkJob } from '#kestrel-admin/types/api'
import type { Capability } from '#kestrel-admin/types/kestrel'
import { toApiError } from '#kestrel-core/app/utils/api-error'
import { failureDisplay, isAnsweredRefusal, outcomeWords } from '../utils/api-failure'
import { isMany, jobRequestFailure, runsAsJob } from '../utils/bulk-jobs'
import { routeFrom } from '../utils/capabilities'
import type { DeleteConsent } from '../utils/delete-consent'
import type { DisplayText } from '../utils/display-text'
import { randomId } from '../utils/random-id'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useBulkJobs, type JobOrigin } from '#kestrel-admin/composables/useBulkJobs'
import { useT } from '#kestrel-admin/composables/useT'
import { useToast } from '#kestrel-admin/composables/useToast'
import { sayCorrections, startFields } from '../actions/steps/corrected'

/** An action on the entries of a selection, each with the `updatedAt` it was listed with and what deleting it agrees to break. */
export interface BulkStart {
  /** The route the schema names for the action; without one it runs entry by entry. */
  route: Capability | undefined
  entries: readonly ({ id: string; updatedAt?: number | null } & DeleteConsent)[]
  /** What the job is sent in place of `entries` with their versions, for an action that takes them another way. */
  selection?: Readonly<Record<string, unknown>>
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
export function bulkOriginOf(
  ids: readonly string[],
  nameOf: (id: string) => string | undefined,
  locale?: string,
): JobOrigin {
  const names = Object.fromEntries(
    ids.flatMap((id) => {
      const name = nameOf(id)
      return name === undefined ? [] : [[id, name]]
    }),
  )
  return { names, ...(locale === undefined ? {} : { locale }) }
}

/** Starts an action on many entries as a job of the server. */
export function useBulkStart(): {
  /** The entries of `ids` the action can take: all, or those of known version where there are more than the `mostInTab` the browser takes. The others are then `leftOut`. */
  admit: (
    route: Capability | undefined,
    ids: readonly string[],
    versionOf: (id: string) => number | null | undefined,
    mostInTab: number,
  ) => string[]
  leftOut: Ref<readonly string[]>
  /** Whether the action runs as a job; a selection with an entry of unknown version does not. */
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
  const { t, lang } = useT()
  const toast = useToast()
  const threshold = useRuntimeConfig().public.kestrelBulkThreshold
  const starting = ref(false)
  const failure = ref<StartFailure | null>(null)
  const leftOut = shallowRef<readonly string[]>([])
  let unanswered: { key: string; request: string } | null = null

  const startable = (route: Capability | undefined, count: number): boolean =>
    jobs.available.value && runsAsJob(route, count, threshold)

  const admit: ReturnType<typeof useBulkStart>['admit'] = (route, ids, versionOf, mostInTab) => {
    leftOut.value =
      startable(route, ids.length) && ids.length > mostInTab
        ? ids.filter((id) => typeof versionOf(id) !== 'number')
        : []
    const staying = new Set(leftOut.value)
    return ids.filter((id) => !staying.has(id))
  }

  const asJob = ({ route, entries, selection }: BulkStart): boolean =>
    startable(route, entries.length) &&
    (selection !== undefined || entries.every((entry) => typeof entry.updatedAt === 'number'))

  const staysInTab = (route: Capability | undefined, count: number): boolean =>
    isMany(count, threshold) && !startable(route, count)

  async function start({ route, entries, selection: other, body, query, origin }: BulkStart): Promise<boolean> {
    if (route === undefined || starting.value) return false
    const selection = other ?? { kind: 'entries', entries: entries }
    const request = JSON.stringify([route.path, selection, body, query])
    const key = unanswered?.request === request ? unanswered.key : randomId()
    unanswered = { key, request }
    starting.value = true
    failure.value = null
    try {
      const job = await api<BulkJob>(routeFrom(route), {
        body: {
          requestKey: key,
          selection,
          ...(body === undefined ? {} : { body }),
          ...(query === undefined ? {} : { query }),
        },
      })
      unanswered = null
      sayCorrections({ t, lang: () => lang.value, toast }, [{ answer: job }], startFields(t))
      jobs.note(job, origin)
      return true
    } catch (e) {
      const error = toApiError(e)
      if (error.status >= 400 && error.status < 500) unanswered = null
      failure.value = {
        text: failureDisplay(t, jobRequestFailure(t, error, t('bulkJob.startFailed')), {
          ...error,
          outcome: outcomeWords(t, 'jobStart'),
        }),
        signedOut: error.status === 401,
        refused: isAnsweredRefusal(error),
      }
      return false
    } finally {
      starting.value = false
    }
  }

  return { admit, leftOut, asJob, staysInTab, start, starting, failure }
}
