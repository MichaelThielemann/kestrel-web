import type { Translate } from '../actions/types'
import { pluralRule } from './validation-text'

export interface UploadedEntriesOptions {
  multiple: boolean
  max: number | undefined
  /** Whether the field still holds what it held when the upload was confirmed. */
  unchanged: boolean
}

/** What a media field holds after `ids` were uploaded into it, and what it says about them; no `value` leaves it as it is. */
export interface UploadedEntries {
  value?: string | string[] | null
  notice?: string
}

/** The note on files that did not fit a field with a maximum, after `total` files were uploaded or picked. */
export function fitNotice(
  t: Translate,
  lang: string,
  room: number,
  limit: number,
  source: 'upload' | 'pick',
  total = 0,
): string {
  if (room === 0) return t(`field.media.${source}Full`, { max: limit })
  const form = pluralRule(lang, source === 'upload' ? total - room : room)
  return t(`field.media.${source}Capped_${form}`, { count: room, max: limit, total })
}

/** Appends the files to a field with several, in their order; a field with one takes the last of them unless somebody set it meanwhile. */
export function uploadedEntries(
  t: Translate,
  lang: string,
  current: unknown,
  ids: readonly string[],
  { multiple, max, unchanged }: UploadedEntriesOptions,
): UploadedEntries {
  if (!multiple) return unchanged ? { value: ids[ids.length - 1] ?? null } : { notice: t('field.media.uploadKept') }
  const held = Array.isArray(current) ? current.filter((id): id is string => typeof id === 'string') : []
  const added = ids.filter((id) => !held.includes(id))
  const room = max === undefined ? added.length : Math.max(0, max - held.length)
  const value = [...held, ...added.slice(0, room)]
  return added.length > room && max !== undefined
    ? { value, notice: fitNotice(t, lang, room, max, 'upload', added.length) }
    : { value }
}

export interface PickedEntriesOptions {
  multiple: boolean
  max: number | undefined
}

export interface PickedEntries {
  value: string | string[] | null
  notice?: string
}

/** What a media field holds after a pick confirmed in the library. The pick changes only what differs from `opened`, the selection the library started with: a file deselected since leaves the field, a file selected since is added, and what the field gained or lost in the meantime stays so. A field with several files drops added files that exceed its maximum and says so. */
export function pickedEntries(
  t: Translate,
  lang: string,
  current: readonly string[],
  opened: readonly string[],
  picked: readonly string[],
  { multiple, max }: PickedEntriesOptions,
): PickedEntries {
  const kept = current.filter((id) => picked.includes(id) || !opened.includes(id))
  const chosen = picked.filter((id) => !opened.includes(id) && !kept.includes(id))
  if (!multiple) return { value: chosen[0] ?? kept[0] ?? null }
  const next = [...kept, ...chosen]
  if (max === undefined || next.length <= max || next.length <= current.length) return { value: next }
  const room = Math.max(0, max - kept.length)
  return { value: [...kept, ...chosen.slice(0, room)], notice: fitNotice(t, lang, room, max, 'pick') }
}
