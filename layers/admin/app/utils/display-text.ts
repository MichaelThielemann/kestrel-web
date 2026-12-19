/** One segment of a failure's technical line, such as the pipeline or the error id; `errorId` marks the segment that names the error id, which gets a copy button. */
export interface TechnicalPart {
  text: string
  errorId?: string
}

/** A failure text for an editor and, apart from it, the technical segments a report to support needs. */
export interface FailureParts {
  message: string
  technical?: readonly TechnicalPart[]
}

/** What a toast, an alert or a progress row shows: a plain string, or a failure with its technical line, which `KestrelUiMessageLines` sets apart. */
export type DisplayText = string | FailureParts

/** The sentence of `text` without its technical line. */
export const messageOf = (text: DisplayText): string => (typeof text === 'string' ? text : text.message)

/** The technical segments of `text`; none for a plain string. */
export const technicalOf = (text: DisplayText): readonly TechnicalPart[] => (typeof text === 'string' ? [] : text.technical ?? [])

/** `parts` as a plain string when it has no technical segment, so that a plain failure stays plain. */
export const compactText = (parts: FailureParts): DisplayText => (parts.technical?.length ? parts : parts.message)

/** `text` with its sentence changed by `change` and its technical line kept. */
export const withMessage = (text: DisplayText, change: (message: string) => string): DisplayText =>
  typeof text === 'string' ? change(text) : { ...text, message: change(text.message) }

/** Several texts as one: their sentences in order, followed by all their technical segments. */
export function joinTexts(texts: readonly DisplayText[]): DisplayText {
  const technical: TechnicalPart[] = []
  for (const part of texts.flatMap(technicalOf)) {
    if (part.errorId || !technical.some((kept) => !kept.errorId && kept.text === part.text)) technical.push(part)
  }
  return compactText({ message: texts.map(messageOf).join(' '), technical })
}

/** `text` in one line, for a live region or any other place that takes a string: the sentence, followed by the technical segments. */
export function plainText(text: DisplayText): string {
  const technical = technicalOf(text)
  return technical.length ? `${messageOf(text)} ${technical.map((part) => part.text).join(' · ')}` : messageOf(text)
}

/** The error id `text` names, in its technical line or, for a plain string, `id` when the string contains it. */
export function shownErrorId(text: DisplayText, id: string | undefined): string | undefined {
  if (typeof text !== 'string') return technicalOf(text).find((part) => part.errorId)?.errorId ?? (id && text.message.includes(id) ? id : undefined)
  return id && text.includes(id) ? id : undefined
}
