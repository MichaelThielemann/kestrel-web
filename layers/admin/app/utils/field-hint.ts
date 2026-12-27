const ENDS_A_SENTENCE = /[.!?…:;]$/

/** Joins the help texts a field shows into one: the one the project wrote comes first, the built-in one follows, and a text without a final stop gets one before the next follows. */
export function joinHints(...parts: Array<string | null | undefined>): string | undefined {
  const present = parts
    .filter((part): part is string => typeof part === 'string' && part.trim() !== '')
    .map((part) => part.trim())
  if (present.length === 0) return undefined
  return present
    .map((part, index) => (index < present.length - 1 && !ENDS_A_SENTENCE.test(part) ? `${part}.` : part))
    .join(' ')
}
