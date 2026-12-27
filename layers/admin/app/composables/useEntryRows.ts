import { computed, type ComputedRef, type Ref } from 'vue'
import type { BulkJob } from '#kestrel-admin/types/api'
import { failedItem, jobLocale } from '../utils/bulk-jobs'
import type { BulkVerb } from '../utils/bulk-outcome'
import { entryFailure, type EntryFailure, type ResultRow, type WaitingRow } from '../utils/bulk-result'
import { findCollection } from '../utils/collections'
import { referrerPath } from '../utils/referrer-label'
import type { JobResult } from '#kestrel-admin/composables/useBulkJobResult'
import type { JobOrigin } from '#kestrel-admin/composables/useBulkJobs'
import { useEntryReason } from '#kestrel-admin/composables/useEntryReason'
import { useReferrerLabels } from '#kestrel-admin/composables/useReferrerLabels'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useT } from '#kestrel-admin/composables/useT'

/** What the rows of a job's result are built from; `origin` is what the page knows of a job started here. */
export interface JobRowsOptions {
  job: () => BulkJob
  verb: () => BulkVerb
  origin: () => JobOrigin | undefined
  result: Readonly<Ref<JobResult | null>>
}

/** The failed entries of a job and those it did not reach, each with the name it goes by and where it opens. */
export interface JobRows {
  rows: ComputedRef<readonly ResultRow[]>
  left: ComputedRef<readonly WaitingRow[]>
}

/** Whether a verb removes entries, so that a stored change means the entry is gone. */
export const removesEntries = ({ kind }: BulkVerb): boolean => kind === 'delete' || kind === 'trash'

/** The rows of a job on the entries of a collection, named as the list showed them, else as the entries are called now. */
export function useEntryRows({ job, verb, origin, result }: JobRowsOptions): JobRows {
  const { t } = useT()
  const { schema } = useSchema()
  const reasonOf = useEntryReason(() => findCollection(schema.value, job().collection))

  const locale = computed(() => jobLocale(job()) ?? origin()?.locale)
  const refOf = (id: string) => ({
    type: job().collection,
    id,
    fields: [],
    ...(locale.value === undefined ? {} : { locale: locale.value }),
  })
  const nameOf = (id: string) => origin()?.names[id]
  const isDeleted = (failure: Pick<EntryFailure, 'gone' | 'written'>) =>
    failure.gone === true || (removesEntries(verb()) && failure.written === true)
  const listed = computed(() =>
    (result.value?.failures ?? []).map((failure) => {
      const item = failedItem(failure)
      return { ...entryFailure(item, reasonOf(item, locale.value)), triable: failure.retryable }
    }),
  )
  const unnamed = computed(() =>
    [
      ...listed.value.filter((failure) => !isDeleted(failure)).map((failure) => failure.id),
      ...(result.value?.left ?? []),
    ]
      .filter((id) => nameOf(id) === undefined)
      .map(refOf),
  )
  const { labelOf, canOpen, isGone } = useReferrerLabels(unnamed, () => true)
  const isMissing = (id: string) => nameOf(id) === undefined && isGone(refOf(id))

  function shown(id: string, deleted: boolean) {
    const name = nameOf(id)
    if (deleted || isMissing(id)) return { id, name: name ?? t('bulkJob.deletedEntry') }
    const query = locale.value === undefined ? '' : `?locale=${encodeURIComponent(locale.value)}`
    return {
      id,
      name: name ?? labelOf(refOf(id)),
      ...(name !== undefined || canOpen(refOf(id)) ? { to: `${referrerPath(refOf(id))}${query}` } : {}),
    }
  }

  return {
    rows: computed(() =>
      listed.value.map((failure) => ({
        ...failure,
        ...(isMissing(failure.id)
          ? { reason: { message: t('list.entryGone'), fix: t('list.entryGone.fix') }, refs: [] }
          : {}),
        ...shown(failure.id, isDeleted(failure)),
      })),
    ),
    left: computed(() => (result.value?.left ?? []).map((id) => shown(id, false))),
  }
}
