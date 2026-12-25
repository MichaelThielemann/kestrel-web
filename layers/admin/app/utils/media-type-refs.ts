import { boundaryCast } from '#kestrel/cast'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { matchesMediaAccept, mediaAcceptPatterns, type MediaAccept } from '#kestrel-core/app/utils/media-accept'

/** The files a value holds in a media field that accepts only some types, with the patterns it accepts. */
export interface MediaRefs {
  patterns: string[]
  ids: string[]
  /** Where the field stands below the value, as a JSON Pointer such as `/1/icon`; empty for the value itself. */
  path: string
}

/** The media fields `field` holds in `value`, below repeater rows too, that restrict the types they accept; a field that accepts any type is left out. */
export function mediaRefsOf(field: SerializedField, value: unknown, path = ''): MediaRefs[] {
  if (field.type === 'media') {
    const patterns = mediaAcceptPatterns(boundaryCast<MediaAccept | undefined>(field.options?.accept, 'json'))
    const ids = typeof value === 'string' ? [value] : Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : []
    return patterns === null || ids.length === 0 ? [] : [{ patterns, ids, path }]
  }
  if (field.type === 'repeater' && Array.isArray(value)) {
    const inner = boundaryCast<Record<string, SerializedField> | undefined>(field.options?.fields, 'json') ?? {}
    return value.flatMap((row, index) => {
      if (typeof row !== 'object' || row === null) return []
      const cells = boundaryCast<Record<string, unknown>>(row, 'json')
      return Object.entries(inner).flatMap(([name, cell]) => mediaRefsOf(cell, cells[name], `${path}/${index}/${name}`))
    })
  }
  return []
}

/** The first stored file whose type its field does not accept, with the patterns it was held to and its place; a file of an unknown type, or not in the library, is left out. */
export function refusedMedia(refs: readonly MediaRefs[], contentTypes: ReadonlyMap<string, string | null>): { patterns: string[], contentType: string, path: string } | undefined {
  for (const { patterns, ids, path } of refs) {
    for (const id of ids) {
      const contentType = contentTypes.get(id)
      if (contentType && !matchesMediaAccept(contentType, patterns)) return { patterns, contentType, path }
    }
  }
  return undefined
}
