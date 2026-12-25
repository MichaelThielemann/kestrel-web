import type { Provenance } from '#kestrel-admin/types/api'
import type { Translate } from '../actions/types'
import type { FailureParts } from './display-text'
import { seesServerDetail } from './reason-text'
import type { MediaTextOrigins } from './text-origin'

export interface MediaMetaLoaded {
  alt: string | null
  title: string | null
  description: string | null
}

/** The texts of a file, in the order they are shown. */
export const MEDIA_TEXTS = ['alt', 'title', 'description'] as const

/** What the texts of a file are called, each with the language of `locale` where one is given. */
export function mediaTextLabels(t: Translate, locale?: string): Record<typeof MEDIA_TEXTS[number], string> {
  const named = (label: string) => (locale === undefined ? label : `${label} (${locale.toUpperCase()})`)
  return { alt: named(t('mediaViewer.alt')), title: named(t('mediaViewer.titleLabel')), description: named(t('mediaViewer.descriptionLabel')) }
}

export interface MediaMetaCurrent {
  alt: string
  title: string
  description: string
}

/** The texts of a file in one language and the `updatedAt` they were read with, which their save is checked against; `null` when the caller may not read it. */
export interface MediaMetaBase extends MediaMetaLoaded {
  updatedAt: number | null
}

/** The texts of no file. */
export const noMeta = (): MediaMetaBase => ({ alt: null, title: null, description: null, updatedAt: null })

/** The texts of `item` with the version they were read with. */
export const metaOf = (item: MediaMetaLoaded & { updatedAt?: number }): MediaMetaBase => ({ alt: item.alt, title: item.title, description: item.description, updatedAt: item.updatedAt ?? null })

/** Why an account that may not read when a file was saved cannot change its texts, and what helps; the key of the field only for who manages the system. */
export const versionUnknownText = (t: Translate): FailureParts => ({
  message: t('mediaConflict.versionUnknown'),
  fix: t(seesServerDetail() ? 'mediaConflict.versionUnknownFixManager' : 'mediaConflict.versionUnknownFix'),
})

export type MediaMetaFields = Partial<{ alt: string | null, title: string | null, description: string | null }>

export interface MediaMetaSave { locale: string; fields: MediaMetaFields; base: MediaMetaBase; origins?: MediaTextOrigins }
export interface MediaViewerSave { provenance?: Provenance; meta?: MediaMetaSave }

export function changedMetaFields(loaded: MediaMetaLoaded, current: MediaMetaCurrent): MediaMetaFields {
  const fields: MediaMetaFields = {}
  for (const key of MEDIA_TEXTS) {
    const before = (loaded[key] ?? '').trim()
    const after = current[key].trim()
    if (after === before) continue
    fields[key] = after === '' ? null : after
  }
  return fields
}
