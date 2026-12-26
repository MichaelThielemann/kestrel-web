import type { BulkJob, BulkJobDetail } from '#kestrel-admin/types/api'
import type { DisplayText } from '../utils/display-text'
import { findCollection } from '../utils/collections'
import { correctedEntriesOf, restoredCorrections, type CorrectedEntries } from '../utils/reported-corrections'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useBlocks } from '#kestrel-admin/composables/useBlocks'
import type { JobOrigin } from '#kestrel-admin/composables/useBulkJobs'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useT } from '#kestrel-admin/composables/useT'

const PAGE = 100

/** What jobs that restored entries from the trash corrected in them. */
export function useRestoredCorrections(): {
  /** The notice for `entries` of `job`, named as `origin` knows them; `null` without one. */
  noticeOf: (job: BulkJob, entries: CorrectedEntries['items'], origin: JobOrigin | undefined) => DisplayText | null
  /** Reads every corrected entry of a job. */
  read: (job: BulkJob) => Promise<CorrectedEntries['items']>
} {
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const { schema } = useSchema()
  const { blocks } = useBlocks()
  const { t, lang } = useT()

  return {
    noticeOf: (job, entries, origin) => restoredCorrections(t, lang.value, entries, (id) => origin?.names[id], { fields: findCollection(schema.value, job.collection)?.fields ?? {}, blocks: blocks.value }),
    async read(job) {
      const found: CorrectedEntries['items'][number][] = []
      for (let offset = 0; ; offset += PAGE) {
        const { items, total } = correctedEntriesOf(await api<BulkJobDetail>(capabilities.route('readBulkJob', { id: job.id }), { query: { limit: PAGE, offset }, background: true }))
        found.push(...items)
        if (offset + PAGE >= total) return found
      }
    },
  }
}
