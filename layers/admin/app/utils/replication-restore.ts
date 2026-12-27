/** A run of a message that is either plain text or a technical value shown as code. */
export interface MessagePart {
  text: string
  code: string | undefined
}

/** The slot markers a message passes to the translator in place of values that are shown as code. */
export const CODE_SLOTS = { first: '\uE000', second: '\uE001', third: '\uE002' } as const

/** The `--at` argument `kestrel restore` takes for an instant: ISO 8601 in UTC, without a zero fraction. */
export function restoreInstant(ms: number): string {
  return new Date(ms).toISOString().replace('.000Z', 'Z')
}

/** The command that restores the database the replica held at `time`. */
export function restoreCommand(time: string): string {
  return `kestrel restore --at ${time}`
}

/** Splits a translated message that carries slot markers into text runs and the code values the markers stand for. */
export function messageParts(text: string, codes: Partial<Record<string, string>>): MessagePart[] {
  return text
    .split(/([\uE000-\uE002])/)
    .filter((part) => part !== '')
    .map((part) => ({ text: part, code: codes[part] }))
}
