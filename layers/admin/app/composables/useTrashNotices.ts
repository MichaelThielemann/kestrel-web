import type { Ref } from 'vue'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import type { TrashRestoreOutcome } from '../actions/collectionTrash'
import { documentRef, offlineCount, restoredCount, type TrashComesBack } from '../utils/collection-trash'
import { findCollection } from '../utils/collections'
import { countMessage } from '../utils/count-message'
import { gapPlaces, type GapGroup } from '../utils/gap-places'
import type { RecordRef } from '../utils/referrer-label'
import { replacedLines, replacedText } from '../utils/replaced-choices'
import { noteText, type RestoredNotice } from '../utils/restore-notes'
import { offlineReason } from '../utils/trash-draft'
import { useBlocks } from '#kestrel-admin/composables/useBlocks'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useT } from '#kestrel-admin/composables/useT'

const GAPS_OF_ONE = {
  toast: ['trash.restoredGaps', 'trash.restoredGaps.offline'],
  dialog: ['trash.problems.gaps', 'trash.problems.gaps.offline'],
} as const
const GAPS_OF_MANY = [
  'trash.restoredGapsPlural',
  'trash.restoredGapsPluralAllOffline',
  'trash.restoredGapsPluralOffline',
] as const

const NAMED = 3
const NAME_LENGTH = 30
const cut = (name: string): string =>
  name.length > NAME_LENGTH ? `${name.slice(0, NAME_LENGTH - 1).trimEnd()}…` : name

/** What there is to say about entries of the trash of a collection that came back, for a toast or for the dialog of the result, which also links them. */
export function useTrashNotices(
  collection: Ref<string>,
  opts: {
    fields?: Ref<Record<string, SerializedField> | undefined>
    comesBack?: Ref<TrashComesBack>
    nameOf: (id: string) => string
    documentOf: (id: string) => string | undefined
  },
) {
  const { t, lang } = useT()
  const { blocks } = useBlocks()
  const { schema: site } = useSchema()
  const capabilities = useCapabilities()
  const { nameOf } = opts

  const mayPublish = (outcomes: TrashRestoreOutcome[]) =>
    opts.comesBack?.value !== 'draft' && !outcomes.some((outcome) => outcome.draftCauses?.includes('permission'))
  const schemaOf = () => ({ fields: opts.fields?.value ?? {}, blocks: blocks.value })
  const languageOf = (outcome: TrashRestoreOutcome) =>
    outcome.kind === 'translation' ? outcome.locales[0] : site.value?.locales.primary
  const placesOf = (outcome: TrashRestoreOutcome, groups: GapGroup[]): string =>
    gapPlaces(groups, null, schemaOf(), lang.value, t, languageOf(outcome))

  function namesOf(outcomes: TrashRestoreOutcome[]): string {
    const names = outcomes
      .slice(0, NAMED)
      .map((outcome) => t('trash.restoredGaps.entry', { name: cut(nameOf(outcome.id)) }))
      .join(', ')
    return outcomes.length > NAMED ? t('gaps.more', { places: names, n: outcomes.length - NAMED }) : names
  }

  function refsOf(outcome: TrashRestoreOutcome, groups: GapGroup[] = []): RecordRef[] {
    if (!capabilities.hasVerb(collection.value, 'readAny')) return []
    return groups.flatMap(({ document, locale }) =>
      typeof document?.id === 'string'
        ? [documentRef(collection.value, document.id, locale ?? outcome.locales[0])]
        : [],
    )
  }

  function documentsOf({ id, locales }: TrashRestoreOutcome): RecordRef[] {
    const documentId = opts.documentOf(id)
    if (documentId === undefined || !capabilities.hasVerb(collection.value, 'readAny')) return []
    return (locales.length > 0 ? locales : [undefined]).map((locale) =>
      documentRef(collection.value, documentId, locale),
    )
  }

  function gaps(outcomes: TrashRestoreOutcome[], inDialog: boolean): RestoredNotice | null {
    const found = outcomes.filter((outcome) => outcome.gaps)
    const [first] = found
    if (!first?.gaps) return null
    const drafts = offlineCount(outcomes)
    const back = restoredCount(outcomes)
    const refs = inDialog ? found.flatMap((outcome) => refsOf(outcome, outcome.gaps)) : []
    const fix = t(
      drafts > 0 && mayPublish(outcomes) ? 'trash.restoredGaps.publishFix' : 'reason.content.incomplete.fix',
    )
    if (back === 1) {
      const places = placesOf(first, first.gaps)
      return {
        message: t(GAPS_OF_ONE[inDialog ? 'dialog' : 'toast'][drafts ? 1 : 0], { name: cut(nameOf(first.id)), places }),
        fix,
        refs,
      }
    }
    if (refs.length > 0)
      return {
        message: noteText(
          t,
          'incomplete',
          found.length,
          found.every((outcome) => outcome.offline === true),
        ),
        fix,
        refs,
      }
    const state = drafts === 0 ? 0 : drafts === back ? 1 : 2
    const others = inDialog ? undefined : offlineReason(t, outcomes, mayPublish(outcomes))?.cause
    return {
      message: [t(GAPS_OF_MANY[state], { n: back, offline: drafts, places: namesOf(found) }), others]
        .filter(Boolean)
        .join(' '),
      fix,
      refs,
    }
  }

  const kept =
    (note: 'unoffered' | 'undeclared') =>
    (outcomes: TrashRestoreOutcome[], inDialog: boolean): RestoredNotice | null => {
      const found = outcomes.flatMap((outcome) => (outcome[note] ? [{ outcome, groups: outcome[note] }] : []))
      const [first] = found
      if (first === undefined) return null
      const fix = t(`trash.${note}.fix`)
      const refs = inDialog ? found.flatMap(({ outcome, groups }) => refsOf(outcome, groups)) : []
      const places = placesOf(first.outcome, first.groups)
      if (inDialog && found.length === 1)
        return { message: t(`trash.problems.${note}`, { name: cut(nameOf(first.outcome.id)), places }), fix, refs }
      if (refs.length > 0) return { message: noteText(t, note, found.length, false), fix, refs }
      return {
        message: t(`trash.${note}`, {
          places: restoredCount(outcomes) === 1 ? places : namesOf(found.map(({ outcome }) => outcome)),
        }),
        fix,
      }
    }

  function replaced(outcomes: TrashRestoreOutcome[], inDialog: boolean): RestoredNotice | null {
    const found = outcomes.filter((outcome) => outcome.replaced)
    const [first] = found
    if (!first?.replaced) return null
    const fix = t('trash.replaced.fix')
    const refs = inDialog ? found.flatMap(documentsOf) : []
    const owner = findCollection(site.value, collection.value) ?? { fields: opts.fields?.value ?? {} }
    if (found.length > 1)
      return {
        message: noteText(t, 'replaced', found.length, false),
        lines: [
          ...replacedLines(
            t,
            lang.value,
            found.flatMap((outcome) => outcome.replaced ?? []),
            owner,
          ),
          ...(refs.length > 0 ? [] : [namesOf(found)]),
        ],
        fix,
        refs,
      }
    const choices = replacedText(t, lang.value, first.replaced, owner, languageOf(first))
    return {
      message:
        inDialog || restoredCount(outcomes) > 1
          ? t('trash.problems.replaced', { name: cut(nameOf(first.id)), choices })
          : t('trash.replaced', { choices }),
      fix,
      refs,
    }
  }

  function offline(outcomes: TrashRestoreOutcome[], inDialog: boolean): RestoredNotice | null {
    const reason = offlineReason(t, outcomes, mayPublish(outcomes))
    if (reason === null) return null
    if (!inDialog) return { message: `${offlineText(outcomes)} ${reason.cause}`, fix: reason.fix }
    const found = outcomes.filter((outcome) => outcome.restored && outcome.offline && !outcome.gaps)
    const refs = found.flatMap(documentsOf)
    return {
      message: `${countMessage(t, 'trash.problems.offline', found.length)} ${reason.cause}`,
      ...(refs.length > 0 ? {} : { lines: [namesOf(found)] }),
      fix: reason.fix,
      refs,
    }
  }

  function offlineText(outcomes: TrashRestoreOutcome[]): string {
    const drafts = offlineCount(outcomes)
    const back = restoredCount(outcomes)
    if (back > 1)
      return t(drafts === back ? 'trash.restoredOfflineAll' : 'trash.restoredOfflinePlural', {
        n: back,
        offline: drafts,
      })
    return outcomes.some((outcome) => outcome.restored && outcome.kind === 'translation')
      ? t('trash.restoredOfflineTranslation')
      : t('trash.restoredOffline')
  }

  return { gaps, unoffered: kept('unoffered'), undeclared: kept('undeclared'), replaced, offline }
}
