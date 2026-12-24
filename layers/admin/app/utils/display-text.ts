import type { PlaceLink } from './gap-places'
/** One segment of a failure's technical line, such as the pipeline or the error id; `errorId` marks the segment that names the error id, which gets a copy button. */
export interface TechnicalPart {
  text: string
  errorId?: string
}

/** A failure text for an editor and, apart from it, what to do about it and the technical segments a report to support needs. */
export interface FailureParts {
  message: string
  fix?: string
  /** Said elsewhere already, such as in a dialog: no toast repeats it. */
  silent?: boolean
  /** The places `message` names by these labels, which an editor leads to. */
  places?: readonly PlaceLink[]
  technical?: readonly TechnicalPart[]
}

/** What a toast, an alert or a progress row shows: a plain string, or a failure with its technical line, which `KestrelUiMessageLines` sets apart. */
export type DisplayText = string | FailureParts

/** The sentence of `text` without its technical line. */
export const messageOf = (text: DisplayText): string => (typeof text === 'string' ? text : text.message)

/** The technical segments of `text`; none for a plain string. */
export const technicalOf = (text: DisplayText): readonly TechnicalPart[] => (typeof text === 'string' ? [] : text.technical ?? [])

/** What to do about `text`; undefined for a plain string. */
export const fixOf = (text: DisplayText): string | undefined => (typeof text === 'string' ? undefined : text.fix)

/** Whether `text` must not be toasted. */
export const isSilent = (text: DisplayText): boolean => typeof text !== 'string' && text.silent === true

const placesOf = (...texts: readonly DisplayText[]): { places?: readonly PlaceLink[] } => {
  const places = texts.flatMap((text) => (typeof text === 'string' ? [] : text.places ?? []))
  return places.length ? { places } : {}
}

/** `parts` as a plain string when it has neither a fix nor a technical segment nor a place to lead to, so that a plain failure stays plain. */
export const compactText = (parts: FailureParts): DisplayText => (parts.technical?.length || parts.fix || parts.silent || parts.places?.length ? parts : parts.message)

/** `text` with its sentence changed by `change` and its technical line kept; one that then says something else is no longer silent. */
export function withMessage(text: DisplayText, change: (message: string) => string): DisplayText {
  if (typeof text === 'string') return change(text)
  const { silent, ...rest } = text
  const message = change(text.message)
  return { ...rest, message, ...(silent === true && message === text.message ? { silent } : {}) }
}

/** `text` with `fix` as what to do about it; unchanged without one. */
export const withFix = (text: DisplayText, fix: string | undefined): DisplayText =>
  fix === undefined ? text : compactText({ message: messageOf(text), technical: technicalOf(text), fix, ...placesOf(text) })

/** Several texts as one: their sentences in order, followed by all their technical segments. */
export function joinTexts(texts: readonly DisplayText[]): DisplayText {
  const technical: TechnicalPart[] = []
  for (const part of texts.flatMap(technicalOf)) {
    if (part.errorId || !technical.some((kept) => !kept.errorId && kept.text === part.text)) technical.push(part)
  }
  const fixes = [...new Set(texts.flatMap((text) => fixOf(text) ?? []))]
  return compactText({ message: texts.map(messageOf).join(' '), technical, ...(fixes.length ? { fix: fixes.join(' ') } : {}), ...(texts.length > 0 && texts.every(isSilent) ? { silent: true } : {}), ...placesOf(...texts) })
}

/** `text` in one line, for a live region or any other place that takes a string: the sentence, followed by the fix and the technical segments. */
export function plainText(text: DisplayText): string {
  const technical = technicalOf(text)
  const said = [messageOf(text), ...(fixOf(text) ? [fixOf(text)] : [])].join(' ')
  return technical.length ? `${said} ${technical.map((part) => part.text).join(' · ')}` : said
}

/** The error id `text` names, in its technical line or, for a plain string, `id` when the string contains it. */
export function shownErrorId(text: DisplayText, id: string | undefined): string | undefined {
  if (typeof text !== 'string') return technicalOf(text).find((part) => part.errorId)?.errorId ?? (id && text.message.includes(id) ? id : undefined)
  return id && text.includes(id) ? id : undefined
}
