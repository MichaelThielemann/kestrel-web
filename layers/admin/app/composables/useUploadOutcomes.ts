import type { DisplayText } from '../utils/display-text'
import { compactText, fixOf, messageOf, technicalOf } from '../utils/display-text'
import { pluralRule } from '../utils/validation-text'
import { useToast } from '#kestrel-admin/composables/useToast'
import { useT } from '#kestrel-admin/composables/useT'

/** One upload into a media field, told apart from every other one of the form by its id. */
export interface UploadRef {
  id: string
  name: string
}

/**
 * How an upload ended: its file is in the field, the server or the client refused it, sending it failed, the person
 * cancelled it, the field kept its own value, or the file has no place any more: the block around the field was removed,
 * the row was changed or removed, or the field holds another file by now.
 */
export type FieldUploadEnd =
  | { kind: 'entered'; field: string }
  | {
      kind: 'refused' | 'failed'
      field: string
      said: DisplayText
      noAnswer?: boolean
      goTo?: (names: readonly string[]) => void
    }
  | { kind: 'cancelled' | 'kept' }
  | { kind: 'gone'; field: string; reason: 'block' | 'row' | 'replaced'; block?: string }

type Failure = Extract<FieldUploadEnd, { kind: 'refused' | 'failed' }>

interface FailureToast {
  id: number
  end: Failure
  uploads: UploadRef[]
}

interface Left {
  uploads: readonly UploadRef[]
  how: { published: boolean; merged?: boolean }
  toast: number | null
}

/**
 * Decides what the end of each upload into one form means for the person: the failure and lost-place messages, and the
 * message about a record that was stored without files, which follows those files until each has ended.
 * `publishStep` says whether a save also needs publishing before visitors see it.
 */
export function useUploadOutcomes(publishStep: () => boolean) {
  const { t, lang } = useT()
  const toast = useToast()
  const ends = new Map<string, FieldUploadEnd>()
  const failures = new Map<string, FailureToast>()
  let left: Left | null = null

  const counted = (names: readonly string[]) => pluralRule(lang.value, names.length)

  function goneText(end: Extract<FieldUploadEnd, { kind: 'gone' }>, names: readonly string[]): string {
    const params = { name: names.join(', '), field: end.field, block: end.block ?? '' }
    const form = counted(names)
    if (end.reason === 'block') return t(`field.media.uploadBlockGone_${form}`, params)
    if (end.reason === 'row') return t(`field.media.uploadRowGone_${form}`, params)
    return t(`field.media.uploadReplaced_${form}`, params)
  }

  function pushFailure(key: string, end: Failure, uploads: UploadRef[]): void {
    const names = uploads.map((upload) => upload.name)
    const refused = end.kind === 'refused'
    const said = messageOf(end.said) === t('media.uploadFailedReason') ? '' : messageOf(end.said)
    const cause = refused && said && !/[.!?]$/.test(said) ? `${said}.` : said
    const lead = refused
      ? t(`field.media.uploadRefused_${counted(names)}`, { name: names.join(', ') })
      : t(end.noAnswer ? 'field.media.uploadIn' : 'field.media.uploadFailedIn', {
          name: names.join(', '),
          field: end.field,
        })
    const message = compactText({
      message: [lead, cause].filter(Boolean).join(' '),
      fix: fixOf(end.said),
      technical: technicalOf(end.said),
    })
    const { goTo } = end
    const action = goTo && { label: t('field.media.uploadFailedIn.go'), run: () => goTo(names) }
    const tone = refused ? 'warning' : 'error'
    const id = action ? toast[`${tone}WithAction`](message, action, 0) : toast[tone](message, 0)
    failures.set(key, { id, end, uploads })
  }

  function sayFailure(upload: UploadRef, end: Failure): void {
    const key = `${upload.id.split(':')[0]}\n${messageOf(end.said)}\n${fixOf(end.said) ?? ''}`
    const known = failures.get(key)
    if (known) toast.dismiss(known.id)
    pushFailure(key, end, [...(known?.uploads.filter((other) => other.id !== upload.id) ?? []), upload])
  }

  function takeBackFailures(match: (upload: UploadRef) => boolean): void {
    for (const [key, shown] of [...failures]) {
      const rest = shown.uploads.filter((upload) => !match(upload))
      if (rest.length === shown.uploads.length) continue
      toast.dismiss(shown.id)
      failures.delete(key)
      if (rest.length) pushFailure(key, shown.end, rest)
    }
  }

  function dismissLeft(): void {
    if (left?.toast != null) toast.dismiss(left.toast)
    if (left) left.toast = null
  }

  function renderLeft(): void {
    dismissLeft()
    if (!left) return
    const running = left.uploads.filter((upload) => !ends.has(upload.id)).map((upload) => upload.name)
    if (running.length) {
      const { published, merged } = left.how
      const kind = published ? 'publishedWithout' : 'savedWithout'
      const lead = t(`toast.${kind}_${counted(running)}`, { name: running.join(', ') })
      const fix = t(published && publishStep() ? 'toast.publishedWithout.fixPublish' : `toast.${kind}.fix`)
      left.toast = toast.warning({ message: merged ? `${lead} ${t('toast.othersKept')}` : lead, fix }, 0)
      return
    }
    const entered = new Map<string, string[]>()
    for (const upload of left.uploads) {
      const end = ends.get(upload.id)
      if (end?.kind === 'entered') entered.set(end.field, [...(entered.get(end.field) ?? []), upload.name])
    }
    if (!entered.size) return
    left.toast = toast.info(
      [...entered]
        .map(([field, names]) => t(`toast.nowInField_${counted(names)}`, { name: names.join(', '), field }))
        .join(' '),
      0,
    )
  }

  const lacks = (ids: ReadonlySet<string>) => left?.uploads.some((upload) => ids.has(upload.id)) === true

  return {
    /** An upload was queued, or queued again by a retry. */
    started(upload: UploadRef): void {
      ends.delete(upload.id)
      takeBackFailures((other) => other.id === upload.id)
      if (lacks(new Set([upload.id]))) renderLeft()
    },
    /** `onScreen` is whether the field's own row shows the outcome to the person. */
    ended(uploads: readonly UploadRef[], end: FieldUploadEnd, onScreen = false): void {
      const ids = new Set(uploads.map((upload) => upload.id))
      for (const id of ids) ends.set(id, end)
      takeBackFailures((upload) => ids.has(upload.id))
      if (end.kind === 'refused' || end.kind === 'failed') {
        for (const upload of uploads) if (!onScreen || lacks(new Set([upload.id]))) sayFailure(upload, end)
      }
      if (end.kind === 'gone') {
        const names = uploads.map((upload) => upload.name)
        const fix = t(end.reason === 'replaced' ? 'field.media.uploadReplaced.fix' : 'field.media.uploadGone.fix')
        toast.warning({ message: goneText(end, names), fix }, 0)
      }
      if (lacks(ids)) renderLeft()
    },
    /** Says that `field`, which takes at most `max` files, had no room for `names`, where no row of the field says it. */
    noRoom(names: readonly string[], field: string, max: string): void {
      const message = t(`field.media.uploadNoRoom_${counted(names)}`, { name: names.join(', '), field, max })
      toast.warning({ message, fix: t('field.media.uploadNoRoom.fix') }, 0)
    },
    /** Says that the record was stored without `uploads`, in place of the last such message; without any it only takes that down. */
    sayLeft(uploads: readonly UploadRef[], how: Left['how']): void {
      dismissLeft()
      left = uploads.length ? { uploads: [...uploads], how, toast: null } : null
      for (const upload of uploads) {
        const end = ends.get(upload.id)
        if (end?.kind === 'refused' || end?.kind === 'failed') sayFailure(upload, end)
      }
      renderLeft()
    },
    /** Takes down the failure messages of one field's uploads, for a field that shows them itself. */
    showing(session: string): void {
      takeBackFailures((upload) => upload.id.startsWith(`${session}:`))
    },
    dismiss(): void {
      dismissLeft()
      takeBackFailures(() => true)
    },
  }
}
