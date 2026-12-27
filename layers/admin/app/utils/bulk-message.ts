import type { Translate } from '../actions/types'
import type { InboxMessage, InboxText } from './inbox'
import { worksOnFiles } from './bulk-files'

const BULK_TYPE = 'bulk.finished'

/** The job a message of the bell is about, as it stood when it ended. */
export interface FinishedJob {
  id: string
  action: string
  collection: string
  state: string
  failed: number
}

/** The job behind `message`; `undefined` for a message of another type, or one that names no job. */
export function finishedJobOf({ type, params }: InboxMessage): FinishedJob | undefined {
  const { action, collection, jobId, state, failed } = params
  if (type !== BULK_TYPE || typeof action !== 'string' || typeof collection !== 'string' || typeof jobId !== 'string')
    return undefined
  return {
    id: jobId,
    action,
    collection,
    state: typeof state === 'string' ? state : '',
    failed: typeof failed === 'number' ? failed : 0,
  }
}

/** Where the result of a job opens: over the list it worked on. */
export const jobResultLink = ({ collection, id }: Pick<FinishedJob, 'collection' | 'id'>): string =>
  `/admin/${collection}?job=${encodeURIComponent(id)}`

/** What the bell says about a job that did not get everything done; `action` and `place` are the names of what it did and where. */
export function finishedJobText(t: Translate, job: FinishedJob, action: string, place: string): InboxText {
  const end = job.state === 'stopped' || job.state === 'cancelled' ? job.state : 'finished'
  const failed = t(worksOnFiles(job) ? 'inbox.detail.failedFiles' : 'inbox.detail.failedEntries', {
    failed: job.failed,
  })
  const detail =
    job.failed === 0
      ? t('inbox.detail.notReached')
      : end === 'finished'
        ? failed
        : t('inbox.detail.failedAndRest', { failed })
  return { text: t(`inbox.job.${end}`, { action, place }), detail }
}
