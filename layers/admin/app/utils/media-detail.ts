import type { MediaItem } from '#kestrel-admin/types/api'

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

export const draftOf = (file: Pick<MediaItem, 'filename' | 'alt'>): MediaDetailDraft => ({ filename: file.filename, alt: file.alt ?? '' })

export function draftChanged(base: MediaDetailDraft, draft: MediaDetailDraft): boolean {
  return draft.filename.trim() !== base.filename || draft.alt.trim() !== base.alt.trim()
}

/** The changed fields of a draft against its base; an emptied alt text is saved as removed. */
export function draftSave(base: MediaDetailDraft, draft: MediaDetailDraft): MediaDetailSave {
  const save: MediaDetailSave = {}
  const filename = draft.filename.trim()
  if (filename !== base.filename) save.filename = filename
  const alt = draft.alt.trim()
  if (alt !== base.alt.trim()) save.alt = alt === '' ? null : alt
  return save
}
