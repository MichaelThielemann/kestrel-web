export interface MatchPart {
  text: string
  match: boolean
}

/** Splits `label` around every case-insensitive occurrence of `term`, so the matching parts can be emphasised. */
export function matchParts(label: string, term: string): MatchPart[] {
  const needle = term.trim().toLowerCase()
  const hay = label.toLowerCase()
  if (!needle || hay.length !== label.length) return [{ text: label, match: false }]
  const parts: MatchPart[] = []
  let from = 0
  for (let at = hay.indexOf(needle); at !== -1; at = hay.indexOf(needle, from)) {
    if (at > from) parts.push({ text: label.slice(from, at), match: false })
    parts.push({ text: label.slice(at, at + needle.length), match: true })
    from = at + needle.length
  }
  if (from < label.length) parts.push({ text: label.slice(from), match: false })
  return parts
}
