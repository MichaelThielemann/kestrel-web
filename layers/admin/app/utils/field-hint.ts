/** Joins the help texts a field shows into one: the one the project wrote comes first, the built-in one follows. */
export function joinHints(...parts: Array<string | null | undefined>): string | undefined {
  const present = parts.filter((part): part is string => typeof part === 'string' && part !== '')
  return present.length > 0 ? present.join(' ') : undefined
}
