import type { MediaItem } from '#kestrel-admin/types/api'
import type { SuggestedField } from './text-suggestions'

/** One text's recorded origin, as `updateMedia` takes and answers it. */
export type MediaTextOrigin = NonNullable<MediaItem['textOrigin'][SuggestedField]>

/** How a text came about: `ai` for a suggestion taken over as it was written, `mixed` once an editor changed it. */
export type TextOriginKind = MediaTextOrigin['kind']

export type MediaTextOrigins = Partial<Record<SuggestedField, MediaTextOrigin>>

/** A text a provider wrote and the editor took over: its wording, and the tool and model behind it. */
export interface TakenSuggestion {
  text: string
  tool: string
  model: string
}

/**
 * The origin to record for each changed text. A text taken from a suggestion is `ai` while it reads as the provider
 * wrote it and `mixed` once it differs; a text whose stored origin names a tool stays `mixed` when an editor changes
 * it. A text without either, and a cleared text, gets none, so the server drops any origin it held.
 */
export function originsForSave(
  changed: Readonly<Partial<Record<SuggestedField, string | null>>>,
  taken: Readonly<Partial<Record<SuggestedField, TakenSuggestion>>>,
  stored: Readonly<Partial<Record<SuggestedField, MediaTextOrigin | null>>>,
): MediaTextOrigins {
  const origins: MediaTextOrigins = {}
  for (const field of Object.keys(changed)) {
    if (!isSuggestedField(field)) continue
    const text = changed[field]
    if (text === null || text === undefined) continue
    const suggestion = taken[field]
    if (suggestion !== undefined) {
      origins[field] = {
        kind: text === suggestion.text ? 'ai' : 'mixed',
        tool: suggestion.tool,
        model: suggestion.model,
      }
      continue
    }
    const before = stored[field]
    if (before) origins[field] = { kind: 'mixed', tool: before.tool, model: before.model }
  }
  return origins
}

function isSuggestedField(field: string): field is SuggestedField {
  return field === 'alt' || field === 'title' || field === 'description'
}

/**
 * The mark a text shows: `ai` while it reads as a suggestion taken now or the stored origin names was left as it is,
 * `mixed` once it differs from either, and `null` for a text written by hand or an empty one.
 */
export function originKind(
  current: string,
  taken: Readonly<TakenSuggestion> | undefined,
  stored: Readonly<MediaTextOrigin> | null | undefined,
  loaded: string | null,
): TextOriginKind | null {
  if (current.trim() === '') return null
  if (taken) return current === taken.text ? 'ai' : 'mixed'
  if (!stored) return null
  return current === (loaded ?? '') ? stored.kind : 'mixed'
}

/** The origin the server holds for each suggested text of `item`; `null` for a text without one, also when an older server leaves `textOrigin` out. */
export function storedOriginsOf(item: {
  textOrigin?: MediaItem['textOrigin']
}): Record<SuggestedField, MediaTextOrigin | null> {
  return {
    alt: item.textOrigin?.alt ?? null,
    title: item.textOrigin?.title ?? null,
    description: item.textOrigin?.description ?? null,
  }
}
