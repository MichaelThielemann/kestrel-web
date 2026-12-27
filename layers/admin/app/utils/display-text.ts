import type { PlaceLink } from './gap-places'
/** One segment of a failure's technical line, such as the pipeline or the error id; `errorId` marks the segment that names the error id, which gets a copy button, and `server` the text of the server or of the page, which is English and stands closed up in a disclosure. */
export interface TechnicalPart {
  text: string
  errorId?: string
  server?: boolean
}

/** A failure text for an editor and, apart from it, what to do about it and the technical segments a report to support needs. */
export interface FailureParts {
  /** The sentence; empty where `lines` say it all. */
  message: string
  /** One thing the failure names each, such as a field with what is wrong with it, shown after the sentence. */
  lines?: readonly string[]
  fix?: string
  /** Several causes that each have their own fix, shown in place of `message` and `fix`, which join them for a place that takes one text. */
  blocks?: readonly FailureParts[]
  /** Said elsewhere already, such as in a dialog: no toast repeats it. */
  silent?: boolean
  /** The places `message` or the beginnings of `lines` name by these labels, which an editor leads to. */
  places?: readonly PlaceLink[]
  technical?: readonly TechnicalPart[]
  /** Set where the answer says something the admin has no words for: `all` of it, or a `part` beside what `message` words. */
  unworded?: 'all' | 'part'
}

/** What a toast, an alert or a progress row shows: a plain string, or a failure with its technical line, which `KestrelUiMessageLines` sets apart. */
export type DisplayText = string | FailureParts

/** The sentence of `text` without its technical line. */
export const messageOf = (text: DisplayText): string => (typeof text === 'string' ? text : text.message)

/** The technical segments of `text`; none for a plain string. */
export const technicalOf = (text: DisplayText): readonly TechnicalPart[] =>
  typeof text === 'string' ? [] : (text.technical ?? [])

/** `text` as parts, to add to it. */
export const partsOf = (text: DisplayText): FailureParts => (typeof text === 'string' ? { message: text } : text)

/** The things `text` names line by line; none for a plain string. */
export const linesOf = (text: DisplayText): readonly string[] => (typeof text === 'string' ? [] : (text.lines ?? []))

/** What to do about `text`; undefined for a plain string. */
export const fixOf = (text: DisplayText): string | undefined => (typeof text === 'string' ? undefined : text.fix)

/** Whether `text` must not be toasted. */
export const isSilent = (text: DisplayText): boolean => typeof text !== 'string' && text.silent === true

/** The places `texts` lead to, to spread into the parts of a text built from them; empty without one. */
export const placesOf = (...texts: readonly DisplayText[]): { places?: readonly PlaceLink[] } => {
  const places = texts.flatMap((text) => (typeof text === 'string' ? [] : (text.places ?? [])))
  return places.length ? { places } : {}
}

/** `text` naming its places without leading to them, for a dialog that covers the form. */
export const withoutLinks = (text: DisplayText): DisplayText =>
  typeof text === 'string' || text.places === undefined
    ? text
    : { ...text, places: text.places.map(({ label }) => ({ label })) }

/** Where the links of a notice lead, as JSON Pointers in their order. */
export const pointersOf = (text: DisplayText): string[] =>
  (placesOf(text).places ?? []).flatMap(({ pointer }) => pointer ?? [])

/** Whether the admin has no words at all for why `text` failed, which makes a refusal a failure. */
export const isUnworded = (text: DisplayText): boolean => typeof text !== 'string' && text.unworded === 'all'

const unwordedOf = (text: DisplayText): FailureParts['unworded'] =>
  typeof text === 'string' ? undefined : text.unworded

/** `parts` as a plain string when it says nothing beside its sentence, so that a plain failure stays plain. */
export const compactText = (parts: FailureParts): DisplayText =>
  parts.lines?.length ||
  parts.blocks?.length ||
  parts.technical?.length ||
  parts.fix ||
  parts.silent ||
  parts.places?.length ||
  parts.unworded
    ? parts
    : parts.message

/** `text` with its sentence changed by `change` and its technical line kept; one that then says something else is no longer silent. */
export function withMessage(text: DisplayText, change: (message: string) => string): DisplayText {
  if (typeof text === 'string') return change(text)
  const { silent, blocks: _blocks, ...rest } = text
  const message = change(text.message)
  return { ...rest, message, ...(silent === true && message === text.message ? { silent } : {}) }
}

/** `text` with `fix` as what to do about it; unchanged without one. */
export function withFix(text: DisplayText, fix: string | undefined): DisplayText {
  if (fix === undefined) return text
  const unworded = unwordedOf(text)
  const lines = linesOf(text)
  return compactText({
    message: messageOf(text),
    ...(lines.length ? { lines } : {}),
    technical: technicalOf(text),
    fix,
    ...placesOf(text),
    ...(unworded ? { unworded } : {}),
  })
}

/** Several texts as one: their sentences in order, followed by all their technical segments. */
export function joinTexts(texts: readonly DisplayText[]): DisplayText {
  const technical: TechnicalPart[] = []
  for (const part of texts.flatMap(technicalOf)) {
    if (part.errorId || !technical.some((kept) => !kept.errorId && kept.text === part.text)) technical.push(part)
  }
  const fixes = [...new Set(texts.flatMap((text) => fixOf(text) ?? []))]
  const unworded = texts.some(isUnworded) ? 'all' : texts.map(unwordedOf).find(Boolean)
  const lines = [...new Set(texts.flatMap(linesOf))]
  return compactText({
    message: texts.map(messageOf).filter(Boolean).join(' '),
    ...(lines.length ? { lines } : {}),
    technical,
    ...(fixes.length ? { fix: fixes.join(' ') } : {}),
    ...(texts.length > 0 && texts.every(isSilent) ? { silent: true } : {}),
    ...placesOf(...texts),
    ...(unworded ? { unworded } : {}),
  })
}

/** Like `joinTexts`, but where there are several texts and any names a fix, each stays a block of its own cause and fix. */
export function stackTexts(texts: readonly DisplayText[]): DisplayText {
  const joined = joinTexts(texts)
  if (texts.length < 2 || !texts.some((text) => fixOf(text) !== undefined)) return joined
  return { ...partsOf(joined), blocks: texts.map((text) => compactParts(text)) }
}

const compactParts = (text: DisplayText): FailureParts => {
  const fix = fixOf(text)
  return { message: messageOf(text), ...(fix === undefined ? {} : { fix }) }
}

/** Whether `line` is the place `label` or says what is wrong there. */
export const beginsWith = (line: string, label: string): boolean => line === label || line.startsWith(`${label}:`)

function saidLines(text: DisplayText): string {
  const names = new Set(placesOf(text).places?.map(({ label }) => label))
  return linesOf(text).reduce(
    (said, line, at, lines) =>
      at === 0 ? line : `${said}${names.has(line) && names.has(lines[at - 1] ?? '') ? ',' : ''} ${line}`,
    '',
  )
}

/** `text` in one line, for a live region or any other place that takes a string: the sentence, followed by the fix and the technical segments. */
export function plainText(text: DisplayText): string {
  const technical = technicalOf(text)
  const blocks = typeof text === 'string' ? undefined : text.blocks
  const said = blocks
    ? blocks.map(plainText).join(' ')
    : [messageOf(text), saidLines(text), fixOf(text)].filter(Boolean).join(' ')
  return technical.length ? `${said} ${technical.map((part) => part.text).join(' · ')}` : said
}

/** `plainText` without the text of the server, which stays folded until someone opens it. */
export function spokenText(text: DisplayText): string {
  return plainText(
    typeof text === 'string' ? text : { ...text, technical: technicalOf(text).filter((part) => !part.server) },
  )
}

/** The error id `text` names, in its technical line or, for a plain string, `id` when the string contains it. */
export function shownErrorId(text: DisplayText, id: string | undefined): string | undefined {
  if (typeof text !== 'string')
    return technicalOf(text).find((part) => part.errorId)?.errorId ?? (id && text.message.includes(id) ? id : undefined)
  return id && text.includes(id) ? id : undefined
}
