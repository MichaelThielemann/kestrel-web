import { computed, type ComputedRef } from 'vue'
import type { BulkJob } from '#kestrel-admin/types/api'
import type { JobResult } from '#kestrel-admin/composables/useBulkJobResult'
import type { JobOrigin } from '#kestrel-admin/composables/useBulkJobs'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useRestoredCorrections } from '#kestrel-admin/composables/useRestoredCorrections'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useT } from '#kestrel-admin/composables/useT'
import { documentRef, trashComesBack } from '../utils/collection-trash'
import { findCollection } from '../utils/collections'
import type { RecordRef } from '../utils/referrer-label'
import { replacedLines } from '../utils/replaced-choices'
import { localesIn, NOTES, noteText, emptyIsDraft, type NotedEntry, type RestoredNotice } from '../utils/restore-notes'

/** What the result of a job says about the entries it wrote: which restored ones came back with empty required fields, with values their choices do not offer, with something there is no field for or with a choice replaced by another one, then what it corrected. */
export function useRestoreNotices(
  job: () => BulkJob,
  origin: () => JobOrigin | undefined,
  result: () => JobResult | null,
): ComputedRef<RestoredNotice[]> {
  const { t, lang } = useT()
  const { schema } = useSchema()
  const capabilities = useCapabilities()
  const corrections = useRestoredCorrections()

  function refsOf(entries: readonly NotedEntry[]): RecordRef[] {
    const { collection } = job()
    if (!capabilities.hasVerb(collection, 'readAny')) return []
    return entries.flatMap(({ documentId, locales }) =>
      (locales.length > 0 ? locales : [undefined]).map((locale) => documentRef(collection, documentId, locale)),
    )
  }

  const noted = computed((): RestoredNotice[] => {
    const found = findCollection(schema.value, job().collection)
    const { workflow, transitions } = found ?? {}
    const asDrafts = found !== undefined && emptyIsDraft(found)
    const publishes = workflow !== undefined && trashComesBack(transitions, workflow) !== 'draft'
    const fixes = {
      incomplete: publishes ? 'trash.restoredGaps.publishFix' : 'reason.content.incomplete.fix',
      unoffered: 'trash.unoffered.fix',
      undeclared: 'trash.undeclared.fix',
      replaced: 'trash.replaced.fix',
    } as const
    return NOTES.flatMap((note) => {
      const entries = result()?.noted[note] ?? []
      const choices = entries.flatMap((entry) => entry.choices ?? [])
      return entries.length === 0
        ? []
        : [
            {
              message: noteText(t, note, entries.length, asDrafts),
              ...(choices.length === 0
                ? {}
                : { lines: replacedLines(t, lang.value, choices, found ?? { fields: {} }) }),
              fix: t(fixes[note]),
              refs: refsOf(entries),
            },
          ]
    })
  })

  const corrected = computed((): RestoredNotice[] => {
    const entries = result()?.corrected ?? []
    const refs = refsOf(
      entries.map(({ id, documentId, corrections: { corrections: said } }) => ({
        documentId: documentId ?? origin()?.documents?.[id] ?? id,
        locales: localesIn(said),
      })),
    )
    const notice = corrections.noticeOf(job(), entries, origin(), refs.length > 0)
    return notice === null ? [] : [{ ...notice, tone: 'info', refs }]
  })

  return computed(() => [...noted.value, ...corrected.value])
}
