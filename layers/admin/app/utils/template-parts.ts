/** One piece of a translated sentence: literal text, or the place of the named value `slot`. */
export type TemplatePart = { text: string } | { slot: string }

/** Splits `template`, a sentence with `{name}` placeholders, into its literal pieces and the places of its placeholders, in order. */
export function templateParts(template: string): TemplatePart[] {
  const parts: TemplatePart[] = []
  let last = 0
  for (const match of template.matchAll(/\{(\w+)\}/g)) {
    if (match.index > last) parts.push({ text: template.slice(last, match.index) })
    parts.push({ slot: match[1] ?? '' })
    last = match.index + match[0].length
  }
  if (last < template.length) parts.push({ text: template.slice(last) })
  return parts
}
