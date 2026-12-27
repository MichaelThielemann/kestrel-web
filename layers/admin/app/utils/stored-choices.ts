/** One value a choice field holds, as the field shows it. */
export interface StoredChoice {
  /** What the controls of the field know the value by: the value itself, or a text no choice has for a value that is none in its place, such as a number. */
  key: string
  label: string
  value: unknown
  /** Whether the `choices` of the field do not offer it, which refuses a save that carries it. */
  gone: boolean
}

/** What `value` holds, each value once: a list of its values with `multiple`, else one value. Anything of another form is one value the field does not offer; `describe` words what is no choice. */
export function storedChoices(
  value: unknown,
  choices: readonly { label: string; value: string }[],
  multiple: boolean,
  describe: (entry: unknown) => string,
): StoredChoice[] {
  if (value === undefined || value === null || (value === '' && !multiple && choices.some((one) => one.value === '')))
    return []
  const list = multiple && Array.isArray(value)
  const entries: unknown[] = list ? value : [value]
  const found = new Map<string, StoredChoice>()
  for (const entry of entries) {
    const inPlace = list === multiple && typeof entry === 'string'
    const choice = inPlace ? choices.find((one) => one.value === entry) : undefined
    const key = choice?.value ?? (inPlace && entry ? entry : `\u0000${JSON.stringify(entry)}`)
    if (!found.has(key))
      found.set(key, { key, label: choice?.label ?? describe(entry), value: entry, gone: choice === undefined })
  }
  return [...found.values()]
}
