export type TextHitField = 'alt' | 'title' | 'description' | 'other'

const FIELDS: Exclude<TextHitField, 'other'>[] = ['alt', 'title', 'description']

/**
 * The text that made a file a hit of a search: the first of its alt text, title and description that contains the
 * term; `other` when the server listed the file but only a text in another language can contain it; null when the
 * file name matches.
 */
export function textHit(
  file: { filename: string } & Partial<Record<Exclude<TextHitField, 'other'>, string | null>>,
  term: string,
): TextHitField | null {
  const needle = term.trim().toLowerCase()
  if (!needle || file.filename.toLowerCase().includes(needle)) return null
  return FIELDS.find((field) => file[field]?.toLowerCase().includes(needle)) ?? 'other'
}
