const FALLBACK = 'AD'
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

/** The avatar initials of a login name: its first two characters (whole graphemes, so emoji and combined accents stay intact) in upper case, or a generic pair for an empty name. */
export function avatarInitials(name: string): string {
  const letters = Array.from(graphemes.segment(name.trim()), (part) => part.segment)
  return letters.slice(0, 2).join('').toUpperCase() || FALLBACK
}
