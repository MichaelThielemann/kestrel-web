import { computed } from 'vue'
import { worksOnFiles } from '../utils/bulk-files'
import { verbOf } from '../utils/bulk-jobs'
import { finishedJobOf, finishedJobText, jobResultLink, type FinishedJob } from '../utils/bulk-message'
import { shortLabel } from '../utils/bulk-outcome'
import { inboxLink, inboxText, missedStepOf, type InboxMessage, type InboxText, type MissedStep } from '../utils/inbox'
import { recordTitle } from '../utils/record-title'
import { collectionTypeLabel, referrerHref, referrerKey, type RecordRef } from '../utils/referrer-label'
import { missedReason, transitionLabel } from '../utils/workflow-transitions'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useCollections } from '#kestrel-admin/composables/useCollections'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { useReferrerLabels } from '#kestrel-admin/composables/useReferrerLabels'
import { useT } from '#kestrel-admin/composables/useT'

/**
 * What a row of the bell shows, and where it leads when it is opened; `to` is `undefined` for one that leads nowhere,
 * and as long as `loading` holds, while the server has not answered for the entry yet.
 */
export interface InboxRow extends InboxText {
  to: string | undefined
  loading: boolean
}

/**
 * The wording and the target of the bell's messages. A message about an entry stores no title: the title is read here,
 * in the language the step was planned for and with the rights of the reader. An entry without a title in that language
 * is named by its collection; so is one the reader cannot open, that is not there any more or whose language the site
 * no longer has, and it leads nowhere. `inBackground` tells whether the messages came without the person asking; the
 * titles read because of them are background requests then.
 */
export function useInboxTexts(messages: () => readonly InboxMessage[], inBackground: () => boolean) {
  const { t, lang } = useT()
  const { formatMoment } = useAdminFormat()
  const { collections } = useCollections()
  const { locales } = useContentLocales()

  const collectionOf = (name: string) => collections.value.find((entry) => entry.name === name)
  const localeOf = (step: MissedStep): string | undefined =>
    step.locale !== '' && collectionOf(step.collection)?.translatable !== false ? step.locale : undefined

  function recordOf(step: MissedStep): RecordRef {
    const locale = localeOf(step)
    return { type: step.collection, id: step.id, fields: [], ...(locale === undefined ? {} : { locale }) }
  }

  const hasLanguage = (record: RecordRef): boolean =>
    record.locale === undefined || locales.value.includes(record.locale)

  const records = computed(() => {
    const named = messages()
      .flatMap((message) => missedStepOf(message) ?? [])
      .map(recordOf)
      .filter(hasLanguage)
    return [...new Map(named.map((record) => [referrerKey(record), record])).values()]
  })
  const { docOf, canOpen, isLoading } = useReferrerLabels(records, inBackground)
  const loadingOf = (record: RecordRef): boolean => hasLanguage(record) && isLoading(record)

  function nameOf(step: MissedStep, record: RecordRef): string {
    if (loadingOf(record)) return t('inbox.entry.loading')
    const collection = collectionOf(step.collection)
    const name = recordTitle(collection?.fields ?? {}, docOf(record) ?? {})
    return name === ''
      ? t('inbox.entry.unnamed', { collection: collectionTypeLabel(collection, step.collection, lang.value) })
      : t('inbox.entry.named', { name })
  }

  function entryOf(step: MissedStep): string {
    const record = recordOf(step)
    const entry = nameOf(step, record)
    return record.locale === undefined ? entry : `${entry} (${record.locale.toUpperCase()})`
  }

  function missedRow(step: MissedStep): InboxRow {
    const record = recordOf(step)
    const { cause, fix } = missedReason(step.blocked, record.locale, t, lang.value)
    return {
      text: t('inbox.missed', {
        entry: entryOf(step),
        action: transitionLabel(collectionOf(step.collection) ?? {}, step.transition, t, lang.value),
      }),
      rest: t(step.blocked.code === 'gone' ? 'inbox.missedWhenGone' : 'inbox.missedWhen', {
        when: formatMoment(step.plannedAt),
      }),
      detail: cause,
      ...(fix === undefined ? {} : { fix }),
      to: canOpen(record)
        ? referrerHref(
            record,
            collections.value,
            record.locale === undefined ? '' : `?locale=${encodeURIComponent(record.locale)}`,
          )
        : undefined,
      loading: loadingOf(record),
    }
  }

  function jobRow(job: FinishedJob): InboxRow {
    const collection = collectionOf(job.collection)
    const place = worksOnFiles(job) ? t('media.title') : collectionTypeLabel(collection, job.collection, lang.value)
    return {
      ...finishedJobText(t, job, shortLabel(t, verbOf({ ...job, body: {} }, collection, t, lang.value)), place),
      to: jobResultLink(job),
      loading: false,
    }
  }

  function rowOf(message: InboxMessage): InboxRow {
    const job = finishedJobOf(message)
    if (job !== undefined) return jobRow(job)
    const step = missedStepOf(message)
    return step === undefined ? { ...inboxText(t, message), to: inboxLink(message), loading: false } : missedRow(step)
  }

  return { rowOf }
}
