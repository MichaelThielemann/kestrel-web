const LONGEST = 40

/** `text` with its middle left out where it has more than `longest` characters, by default as many as a line or two of a message holds. */
export function middleCut(text: string, longest = LONGEST): string {
  const characters = Array.from(text)
  if (characters.length <= longest) return text
  const head = Math.ceil((longest - 1) / 2)
  return `${characters.slice(0, head).join('')}…${characters.slice(head + 1 - longest).join('')}`
}
