import type { BulkJob, BulkJobDetail } from '#kestrel-admin/types/api'
import type { FailureParts } from '../utils/display-text'
import { findCollection } from '../utils/collections'
import { correctedEntriesOf, restoredCorrections, type CorrectedEntries } from '../utils/reported-corrections'
import { restoreNotes, type RestoreNotes } from '../utils/restore-notes'
import type { RestoredEntry } from '../utils/restore-left'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useBlocks } from '#kestrel-admin/composables/useBlocks'
import type { JobOrigin } from '#kestrel-admin/composables/useBulkJobs'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useT } from '#kestrel-admin/composables/useT'

const PAGE = 100

/** What jobs corrected in the entries they wrote. */
export function useRestoredCorrections(): {
  /** The notice for `entries` of `job`, named as `origin` knows them, or shorter where links to all of them stand beside it; `null` without one. */
  noticeOf: (
    job: BulkJob,
    entries: CorrectedEntries['items'],
    origin: JobOrigin | undefined,
    linked?: boolean,
  ) => FailureParts | null
  /** Reads every corrected entry of a job, how many restored ones need a look and which entries it restored. */
  read: (
    job: BulkJob,
  ) => Promise<{ entries: CorrectedEntries['items']; notes: RestoreNotes; restored: RestoredEntry[] }>
} {
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const { schema } = useSchema()
  const { blocks } = useBlocks()
  const { t, lang } = useT()

  return {
    noticeOf: (job, entries, origin, linked) =>
      restoredCorrections(
        t,
        lang.value,
        entries,
        (id) => origin?.names[id],
        { fields: findCollection(schema.value, job.collection)?.fields ?? {}, blocks: blocks.value },
        t(job.action === 'restore' ? 'corrections.restoreLead' : 'corrections.lead'),
        linked,
      ),
    async read(job) {
      const found: CorrectedEntries['items'][number][] = []
      const restored: RestoredEntry[] = []
      for (let offset = 0; ; offset += PAGE) {
        const page = await api<BulkJobDetail>(capabilities.route('readBulkJob', { id: job.id }), {
          query: { limit: PAGE, offset },
          background: true,
        })
        const { items, total } = correctedEntriesOf(page)
        found.push(...items)
        restored.push(...(page.restored?.items ?? []))
        if (offset + PAGE >= Math.max(total, page.restored?.total ?? 0))
          return { entries: found, notes: restoreNotes(page), restored }
      }
    },
  }
}
