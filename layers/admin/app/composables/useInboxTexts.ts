import { computed } from 'vue'
import { inboxLink, inboxText, missedStepOf, type InboxMessage, type InboxText, type MissedStep } from '../utils/inbox'
import { recordTitle } from '../utils/record-title'
import { collectionTypeLabel, referrerHref, referrerKey, type RecordRef } from '../utils/referrer-label'
import { missedReason, transitionLabel } from '../utils/workflow-transitions'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useCollections } from '#kestrel-admin/composables/useCollections'
import { useReferrerLabels } from '#kestrel-admin/composables/useReferrerLabels'
import { useT } from '#kestrel-admin/composables/useT'

/** What a row of the bell shows, and where it leads when it is opened; `to` is `undefined` for one that leads nowhere. */
export interface InboxRow extends InboxText {
  to: string | undefined
}

/**
 * The wording and the target of the bell's messages. A message about an entry stores no title: the title is read here,
 * in the language the step was planned for and with the rights of the reader. An entry without a title in that language
 * is named by its collection; so is one the reader cannot open or that is not there any more, and it leads nowhere.
 */
export function useInboxTexts(messages: () => readonly InboxMessage[]) {
  const { t, lang } = useT()
  const { formatMoment } = useAdminFormat()
  const { collections } = useCollections()

  const collectionOf = (name: string) => collections.value.find((entry) => entry.name === name)
  const localeOf = (step: MissedStep): string | undefined => (step.locale !== '' && collectionOf(step.collection)?.translatable !== false ? step.locale : undefined)

  function recordOf(step: MissedStep): RecordRef {
    const locale = localeOf(step)
    return { type: step.collection, id: step.id, fields: [], ...(locale === undefined ? {} : { locale }) }
  }

  const records = computed(() => {
    const found = new Map<string, RecordRef>()
    for (const step of messages().flatMap((message) => missedStepOf(message) ?? [])) found.set(referrerKey(recordOf(step)), recordOf(step))
    return [...found.values()]
  })
  const { docOf, canOpen } = useReferrerLabels(records)

  function entryOf(step: MissedStep): string {
    const record = recordOf(step)
    const collection = collectionOf(step.collection)
    const name = recordTitle(collection?.fields ?? {}, docOf(record) ?? {})
    const entry = name === '' ? t('inbox.entry.unnamed', { collection: collectionTypeLabel(collection, step.collection, lang.value) }) : t('inbox.entry.named', { name })
    return record.locale === undefined ? entry : `${entry} (${record.locale.toUpperCase()})`
  }

  function missedRow(step: MissedStep): InboxRow {
    const record = recordOf(step)
    const params = { entry: entryOf(step), action: transitionLabel(collectionOf(step.collection) ?? {}, step.transition, t, lang.value), when: formatMoment(step.plannedAt) }
    const { cause, fix } = missedReason(step.blocked, record.locale, t, lang.value)
    return {
      text: t(step.blocked.code === 'gone' ? 'inbox.missedGone' : 'inbox.missed', params),
      detail: cause,
      ...(fix === undefined ? {} : { fix }),
      to: canOpen(record) ? referrerHref(record, collections.value, record.locale === undefined ? '' : `?locale=${encodeURIComponent(record.locale)}`) : undefined,
    }
  }

  function rowOf(message: InboxMessage): InboxRow {
    const step = missedStepOf(message)
    return step === undefined ? { ...inboxText(t, message), to: inboxLink(message) } : missedRow(step)
  }

  return { rowOf }
}
