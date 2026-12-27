import type { MediaItem } from '#kestrel-admin/types/api'
import { correctTypedFileName } from './typed-names'

/** What the file detail column saves: only the fields the editor changed. */
export interface MediaDetailSave {
  filename?: string
  alt?: string | null
}

export interface MediaDetailDraft {
  filename: string
  alt: string
}

export const emptyDraft = (): MediaDetailDraft => ({ filename: '', alt: '' })

export const draftOf = (file: Pick<MediaItem, 'filename' | 'alt'>): MediaDetailDraft => ({
  filename: file.filename,
  alt: file.alt ?? '',
})

const sentName = (base: MediaDetailDraft, draft: MediaDetailDraft): string =>
  correctTypedFileName(draft.filename, base.filename).value

export function draftChanged(base: MediaDetailDraft, draft: MediaDetailDraft): boolean {
  return sentName(base, draft) !== base.filename || draft.alt !== base.alt
}

/** The changed fields of a draft against its base; an emptied alt text is saved as removed. */
export function draftSave(base: MediaDetailDraft, draft: MediaDetailDraft): MediaDetailSave {
  const save: MediaDetailSave = {}
  const filename = sentName(base, draft)
  if (filename !== base.filename) save.filename = filename
  if (draft.alt !== base.alt) save.alt = draft.alt === '' ? null : draft.alt
  return save
}

/**
 * The base and the draft of a file whose stored version changed: whatever the draft leaves alone follows. An edited alt
 * text keeps the version it began on, unless `stored` holds that alt text or the edited one, so its save notices that
 * somebody else changed it.
 */
export function followStored<T extends MediaDetailDraft>(
  base: T,
  draft: MediaDetailDraft,
  stored: T,
): { base: T; draft: MediaDetailDraft } {
  const filename = sentName(base, draft) === base.filename ? stored.filename : draft.filename
  if (draft.alt === base.alt) return { base: stored, draft: { filename, alt: stored.alt } }
  return {
    base: stored.alt === base.alt || stored.alt === draft.alt ? stored : { ...base, filename: stored.filename },
    draft: { filename, alt: draft.alt },
  }
}
