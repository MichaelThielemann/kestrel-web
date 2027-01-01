import type { Translate } from '../actions/types'
import type { Question } from '../composables/useConfirmQuestion'
import { pluralRule } from './validation-text'

const discardAndSignOut = (t: Translate, title: string) => ({ title, confirm: t('session.idle.discardSignOut') })

/** Unsaved changes of a record or a setting that would be dropped. */
export function changesQuestion(t: Translate, name?: string, said?: string): Question {
  const title = name ? t('ask.changes.titleNamed', { name }) : t('ask.changes.title')
  const signOut = name ? t('ask.signOut.changesNamed', { name }) : t('ask.signOut.changes')
  return {
    title,
    text: said ?? t('ask.changes.text'),
    confirm: t('ask.changes.confirm'),
    keep: t('ask.changes.keep'),
    signOut: discardAndSignOut(t, signOut),
  }
}

/** Input of a form dialog that nothing keeps. */
export function inputQuestion(t: Translate): Question {
  return {
    title: t('ask.input.title'),
    text: t('ask.input.text'),
    confirm: t('ask.input.confirm'),
    keep: t('ask.changes.keep'),
    signOut: discardAndSignOut(t, t('ask.signOut.input')),
  }
}

export function duplicateQuestion(t: Translate): Question {
  return {
    title: t('ask.duplicate.title'),
    text: t('ask.duplicate.text'),
    confirm: t('ask.duplicate.confirm'),
    keep: t('ask.changes.keep'),
  }
}

export function copyQuestion(t: Translate, locale: string): Question {
  return {
    title: t('ask.copy.title', { locale }),
    text: t('ask.copy.text'),
    confirm: t('ask.copy.confirm'),
    keep: t('ask.changes.keep'),
  }
}

export function cropQuestion(t: Translate): Question {
  return {
    title: t('ask.crop.title'),
    text: t('ask.crop.text'),
    confirm: t('ask.crop.confirm'),
    keep: t('ask.crop.keep'),
  }
}

export function fileQuestion(t: Translate, name: string, gone = false): Question {
  return {
    title: t('ask.changes.titleNamed', { name }),
    file: name,
    text: t(gone ? 'ask.file.goneText' : 'ask.file.text'),
    confirm: t('ask.changes.confirm'),
    keep: t('ask.changes.keep'),
    signOut: discardAndSignOut(t, t('ask.signOut.changesNamed', { name })),
  }
}

export function uploadQuestion(t: Translate): Question {
  return {
    title: t('ask.upload.title'),
    text: t('ask.upload.text'),
    confirm: t('ask.upload.confirm'),
    keep: t('ask.upload.keep'),
    signOut: discardAndSignOut(t, t('ask.signOut.upload')),
  }
}

/** Asked before a write that ends in a navigation which stops a running upload. */
export function uploadWriteQuestion(t: Translate): Question {
  return { ...uploadQuestion(t), text: t('ask.upload.writeText') }
}

export function fileReplaceQuestion(t: Translate): Question {
  return { ...uploadQuestion(t), title: t('ask.replace.title'), text: t('ask.replace.text') }
}

export function importUploadQuestion(t: Translate): Question {
  return {
    ...uploadQuestion(t),
    title: t('ask.importUpload.title'),
    text: t('ask.importUpload.text'),
    harmless: true,
    signOut: { title: t('ask.signOut.importUpload'), confirm: t('nav.signOut') },
  }
}

/** A file other than the one of the open upload, `open`, was started: uploading it discards that upload. */
export function replaceUploadQuestion(t: Translate, open: string, name: string): Question {
  return {
    title: t('transfer.replaceUpload.title'),
    text: `${open} ${t('transfer.replaceUpload.text', { name })}`,
    confirm: t('transfer.replaceUpload.confirm'),
    keep: t('transfer.replaceUpload.keep'),
  }
}

export function recoveryCodesQuestion(t: Translate): Question {
  return {
    title: t('ask.codes.title'),
    text: t('ask.codes.text'),
    confirm: t('ask.codes.confirm'),
    keep: t('ask.codes.keep'),
  }
}

export function enrollmentCodeQuestion(t: Translate): Question {
  return {
    title: t('ask.enrollmentCode.title'),
    text: t('ask.enrollmentCode.text'),
    confirm: t('ask.enrollmentCode.confirm'),
    keep: t('ask.enrollmentCode.keep'),
  }
}

/** Before an export is given up: `running` says that the server goes on with it, `leaving` that the page is left. */
export function exportQuestion(t: Translate, { running = false, leaving = false } = {}): Question {
  return {
    title: t('ask.export.title'),
    text: t(running ? 'ask.export.runningText' : 'ask.export.text'),
    confirm: t(leaving ? 'ask.upload.confirm' : 'ask.export.confirm'),
    keep: t('ask.codes.keep'),
    signOut: running
      ? { title: t('ask.signOut.export'), confirm: t('nav.signOut') }
      : discardAndSignOut(t, t('ask.signOut.export')),
  }
}

export function pickerUploadQuestion(t: Translate): Question {
  return {
    title: t('ask.pickerUpload.title'),
    text: t('ask.pickerUpload.text'),
    confirm: t('ask.pickerUpload.confirm'),
    keep: t('ask.upload.keep'),
  }
}

export function removeJobQuestion(t: Translate, action: string): Question {
  return {
    title: t('ask.removeJob.title', { action }),
    text: t('bulkJob.removeHelp'),
    confirm: t('bulkJob.remove'),
    keep: t('ask.removeJob.keep'),
  }
}

/** Why a save removes content of texts: the editor cannot keep it, or the server allows no such thing in a text. */
export type RemovalCause = 'editor' | 'cleaned'

/** Stored content that a save removes: where it stands and what goes, in a few words. */
export interface Removal {
  place: string
  items: string
  /** A sentence on what follows from it, said once for all places that share it. */
  effect?: string
  /** Everything that goes had words, and all of them are kept. */
  keepsWords?: boolean
}

const placesOf = (t: Translate, removals: readonly Removal[]) =>
  removals.map(({ place, items }) => ({ name: place, text: t('ask.removal.items', { items }) }))

/**
 * Before a save that takes stored content out of texts. `before` says what becomes of the previous version: it is among the
 * versions, it is lost, or it stays public until the working copy is published; null when that is not known. `causes` say
 * why it goes, in the order of `RemovalCause`, and `texts` how many texts lose something.
 */
export function removalQuestion(
  t: Translate,
  removals: readonly Removal[],
  before: 'versions' | 'lost' | 'copy' | null,
  {
    publishing = false,
    causes = ['editor'],
    texts = 0,
  }: { publishing?: boolean; causes?: readonly RemovalCause[]; texts?: number } = {},
): Question {
  return {
    title: t('ask.removal.title'),
    text: [
      t(`ask.removal.cause.${causes.join('-')}`),
      ...(before === null ? [] : [t(`ask.removal.${before}`)]),
      ...(before === 'copy' && causes.includes('cleaned') ? [t('ask.removal.copyLost')] : []),
    ].join(' '),
    warning: [
      texts > 1
        ? t(publishing ? 'ask.removal.leadTextsLive' : 'ask.removal.leadTexts', { n: texts })
        : t(publishing ? 'ask.removal.leadLive' : 'ask.removal.lead'),
      placesOf(t, removals),
      ...new Set(removals.flatMap(({ effect }) => effect ?? [])),
      ...(removals.every(({ keepsWords }) => keepsWords) ? [t('ask.removal.words')] : []),
    ],
    confirm: t(publishing ? 'ask.removal.confirmLive' : 'ask.removal.confirm'),
    keep: t('ask.changes.keep'),
  }
}

function shownText(t: Translate, lang: string, unhidden: number, online: boolean): string | undefined {
  return unhidden === 0
    ? undefined
    : t(`ask.removal.${online ? 'shown' : 'shownLater'}_${pluralRule(lang, unhidden)}`, { n: unhidden })
}

const AGREE = { save: 'ask.removal.confirm', publish: 'ask.removal.confirmLive', restore: 'ask.removal.confirmRestore' }
const LEAD = { save: 'ask.removal.lead', publish: 'ask.removal.leadLive', restore: 'ask.removal.leadRestore' }

/** What is known of the content a write deletes because there is no field for it any more. */
export interface Deletion {
  write: keyof typeof AGREE
  online: boolean
  /** As in `removalQuestion`. */
  before?: 'versions' | 'lost' | 'copy' | null
  /** How many parts there is no field for any more, those that can be named, and how many of them cannot. */
  total: number
  rows?: readonly Removal[]
  more?: number
  /** The hidden blocks that visitors see after the write. */
  unhidden: number
  /** The labels of the fields that are too large to tell such parts in them apart. */
  unread?: readonly string[]
  /** The person said yes to other parts before. */
  again?: boolean
  /** The published version stays among the versions once the working copy is published. */
  keepsVersions?: boolean
  /** How to keep what is needed of the parts whose value the question shows; absent where it shows none. */
  fix?: string
}

/** What the question before the restore of a version can say; `shows`: some content that goes can be seen and copied. */
export interface LostContent extends Pick<Deletion, 'total' | 'rows' | 'more' | 'unread'> {
  before: 'versions' | null
  shows: boolean
}

/** Before a write that deletes stored content there is no field for any more. */
export function deletionQuestion(
  t: Translate,
  lang: string,
  {
    write,
    online,
    before = null,
    total,
    rows = [],
    more = 0,
    unhidden,
    unread = [],
    again = false,
    keepsVersions = false,
    fix,
  }: Deletion,
): Question {
  const shown = shownText(t, lang, unhidden, online)
  const fields = new Intl.ListFormat(lang, { type: 'conjunction' }).format(
    unread.map((field) => t('ask.removal.field', { field })),
  )
  const warning = [
    ...(rows.length === 0 ? [] : [t(LEAD[write]), placesOf(t, rows)]),
    ...(unread.length === 0 ? [] : [t('ask.removal.unreadLost', { fields })]),
    ...(shown === undefined ? [] : [shown]),
  ]
  const fixes = [
    ...(fix === undefined ? [] : [fix]),
    ...(unread.length === 0 || write === 'restore' ? [] : [t('ask.removal.unreadFix')]),
  ]
  return {
    title: t('ask.removal.title'),
    text: [
      ...(again ? [t('ask.removal.again')] : []),
      ...(total === 0 ? [] : [t(`ask.removal.counted_${pluralRule(lang, total)}`, { n: total })]),
      ...(rows.length === 0 || more === 0 ? [] : [t(`ask.removal.more_${pluralRule(lang, more)}`, { n: more })]),
      ...(unread.length === 0 ? [] : [t(`ask.removal.unread_${pluralRule(lang, unread.length)}`, { fields })]),
      ...(before === null ? [] : [t(`ask.removal.${before}`)]),
      ...(before === 'copy' && !keepsVersions ? [t('ask.removal.copyLost')] : []),
    ].join(' '),
    ...(warning.length === 0 ? {} : { warning, ...(fixes.length === 0 ? {} : { fix: fixes.join(' ') }) }),
    confirm: t(AGREE[write]),
    ...(write === 'restore' ? {} : { keep: t('ask.changes.keep') }),
  }
}
