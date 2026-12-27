const RICH_TEXT = /^\s*<(p|h[1-6]|ul|ol|blockquote)[\s>][\s\S]*<\/(?:p|h[1-6]|ul|ol|blockquote)>\s*$/
const ENTITIES: Readonly<Record<string, string>> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&nbsp;': ' ',
}

/** A record's title as one line of text: the words of a value written as rich text, any other string unchanged. */
export function titleText(value: unknown): string {
  if (typeof value !== 'string') return ''
  if (!RICH_TEXT.test(value)) return value
  return value
    .replace(/<\/(p|h[1-6]|li|blockquote)>|<br\s*\/?>/g, ' ')
    .replace(/<[^<>]*>/g, '')
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (entity) => ENTITIES[entity] ?? entity)
    .replace(/\s+/g, ' ')
    .trim()
}
