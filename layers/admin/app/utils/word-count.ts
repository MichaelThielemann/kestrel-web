function segmentedCount(text: string, lang: string | undefined): number | null {
  if (typeof Intl.Segmenter !== 'function') return null
  try {
    let n = 0
    for (const part of new Intl.Segmenter(lang, { granularity: 'word' }).segment(text)) if (part.isWordLike) n++
    return n
  } catch {
    return null
  }
}

/** The number of words in a plain text, counted by the language's word boundaries where the runtime knows them. */
export function countWords(text: string, lang?: string): number {
  const segmented = segmentedCount(text, lang)
  if (segmented !== null) return segmented
  const trimmed = text.trim()
  return trimmed === '' ? 0 : trimmed.split(/\s+/).length
}
