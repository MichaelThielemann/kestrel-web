import type { TrashDraftCause, TrashRestoreOutcome } from '../actions/collectionTrash'
import type { Translate } from '../actions/types'
import type { TrashComesBack } from './collection-trash'
import { countMessage } from './count-message'
import type { FailureParts } from './display-text'

/** What an entry that was live comes back as: what {@link TrashComesBack} says for the caller, or `offline` where the entry itself comes back as a draft for everyone. */
export type TrashReturn = TrashComesBack | 'offline'

const WARNINGS = {
  live: ['trash.restoreDialog.warn', 'trash.restoreDialog.warnTranslation'],
  draft: ['trash.restoreDialog.warnDraft', 'trash.restoreDialog.warnDraftTranslation'],
  unknown: ['trash.restoreDialog.warnStepped', 'trash.restoreDialog.warnSteppedTranslation'],
  offline: ['trash.restoreDialog.warnOffline', 'trash.restoreDialog.warnOfflineTranslation'],
} as const

/** The state of a row in the question before a restore, by what its entry comes back as. */
export const RETURN_STATUS = {
  live: 'trash.restoreDialog.status',
  draft: 'trash.restoreDialog.statusDraft',
  unknown: 'trash.restoreDialog.statusStepped',
  offline: 'trash.restoreDialog.statusDraft',
} as const

/** What an entry the server wants confirmed comes back as, and why and what to do where that is the entry's own doing; `places` names its empty required fields, which alone say nothing about its state. */
export function trashReturn(
  t: Translate,
  { draftCauses }: Pick<TrashRestoreOutcome, 'draftCauses'>,
  forCaller: TrashComesBack,
  places: string,
): { comesBack: TrashReturn; message?: FailureParts } {
  const empty = places === '' ? [] : [t('gaps.empty', { places })]
  if (draftCauses === undefined || forCaller === 'draft')
    return { comesBack: forCaller, ...(empty[0] === undefined ? {} : { message: { message: empty[0] } }) }
  const hidden = draftCauses.includes('hiddenFields')
  const message = [
    ...empty,
    ...(hidden ? [t('trash.draft.hiddenFields')] : []),
    ...(draftCauses.includes('translations') ? [t('trash.draft.translations')] : []),
  ].join(' ')
  return {
    comesBack: 'offline',
    ...(message === ''
      ? {}
      : {
          message: {
            message,
            fix: t(
              hidden
                ? 'trash.restoreDialog.hiddenFix'
                : empty.length > 0
                  ? 'trash.restoreDialog.fillFix'
                  : 'trash.restoreDialog.publishFix',
            ),
          },
        }),
  }
}

/** What the question before a restore says about its entries as a whole. */
export function returnWarning(
  t: Translate,
  rows: readonly { comesBack: TrashReturn; translation?: boolean }[],
): string {
  const n = rows.length
  const offline = rows.filter((row) => row.comesBack === 'offline').length
  const other = rows.find((row) => row.comesBack !== 'offline')?.comesBack
  if (offline > 0 && other !== undefined)
    return t(other === 'live' ? 'trash.restoreDialog.warnMixed' : 'trash.restoreDialog.warnMixedStepped', {
      n,
      live: n - offline,
      draft: offline,
    })
  return countMessage(t, WARNINGS[other ?? 'offline'][rows.every((row) => row.translation === true) ? 1 : 0], n)
}

const CAUSES = {
  hiddenFields: 'trash.draft.hiddenFields',
  translations: 'trash.draft.translationsBack',
  entry: 'trash.draft.entry',
  permission: 'trash.draft.permission',
} as const

const isStated = (cause: TrashDraftCause): cause is keyof typeof CAUSES => cause in CAUSES

/** Why restored entries without an empty required field are offline, and what to do; `null` when there are none. A caller who may not publish is told that and whom to ask. */
export function offlineReason(
  t: Translate,
  outcomes: readonly TrashRestoreOutcome[],
  mayPublish: boolean,
): { cause: string; fix: string } | null {
  const found = outcomes
    .filter((outcome) => outcome.restored && outcome.offline && !outcome.gaps)
    .flatMap((outcome) => outcome.draftCauses ?? [])
    .filter(isStated)
  if (found.length === 0) return null
  const causes = [...new Set(found.map((cause) => (cause === 'translations' && !mayPublish ? 'permission' : cause)))]
  return {
    cause: causes.map((cause) => t(CAUSES[cause])).join(' '),
    fix: t(
      causes.includes('hiddenFields')
        ? 'trash.draft.hiddenFix'
        : !mayPublish || causes.includes('permission')
          ? 'trash.draft.askFix'
          : 'trash.draft.publishFix',
    ),
  }
}
