const LONGEST = 40

/** `text` with its middle left out where it is longer than a line or two of a message holds. */
export function middleCut(text: string): string {
  const characters = Array.from(text)
  if (characters.length <= LONGEST) return text
  const head = Math.ceil((LONGEST - 1) / 2)
  return `${characters.slice(0, head).join('')}…${characters.slice(head + 1 - LONGEST).join('')}`
}
