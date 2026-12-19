const FALLBACK = 'AD'
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

/** The avatar initials of a login name: its first two characters in upper case (whole graphemes, so emoji and combined accents stay intact, and a letter that grows when capitalised cannot push the result past two), or a generic pair for an empty name. */
export function avatarInitials(name: string): string {
  const letters = Array.from(graphemes.segment(name.trim().toUpperCase()), (part) => part.segment)
  return letters.slice(0, 2).join('') || FALLBACK
}
