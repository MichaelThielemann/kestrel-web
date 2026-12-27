import type { Correction, Corrections } from '#kestrel-core/app/types/api'
import {
  CORRECTION_CHANGES,
  type CorrectedValue,
  type CorrectionChange,
} from '@michaelthielemann/kestrel-contracts/helpers/identifiers'
import { controlCharactersIn } from '@michaelthielemann/kestrel-contracts/helpers/text-characters'
import { boundaryCast } from '#kestrel/cast'
import type { Translate } from '../actions/types'
import type { DisplayText } from './display-text'
import { listedPlaces, placeLines } from './gap-places'
import { cleaningLoss } from './richtext/cleaned-content'
import { reportedItems } from './richtext/reported-markup'
import { removedItems } from './richtext/stored-note'
import { pluralRule } from './validation-text'

/** What a corrected value is, where its new form has words of its own. */
export type CorrectedKind = 'folder' | 'fileName' | 'file' | 'from' | 'to' | 'anchor'

/** What a corrected value was before, for a sentence that names the difference. */
export interface CorrectedFrom {
  kind?: CorrectedKind
  given?: string
  stored?: string
}

/** A correction as an answer names it, with the language of the text where a job wrote several. */
export type SaidCorrection = Correction & { locale?: string }

/** The corrections of an answer, and how many there are with those it does not name. */
export interface SaidCorrections extends Omit<Corrections, 'corrections'> {
  corrections: readonly SaidCorrection[]
}

const CHARACTER_NAMES: Readonly<Record<string, string>> = {
  'U+0000': 'corrections.character.null',
  'U+0009': 'corrections.character.tab',
  'U+000A': 'corrections.character.lineFeed',
  'U+000D': 'corrections.character.carriageReturn',
}

/** A control character as an editor reads it: its name where it has a common one, else its code point. */
export function characterName(t: Translate, code: string): string {
  const name = CHARACTER_NAMES[code]
  return name === undefined ? code : t(name)
}

function addressForm(t: Translate, { kind, given, stored }: CorrectedFrom): string {
  if (kind === 'folder') return t('corrections.folderForm')
  if (kind === 'fileName') return t('corrections.fileNameForm')
  if (kind === 'anchor') return t('corrections.anchorForm')
  if (kind === undefined || kind === 'file') return t('corrections.addressForm')
  const said =
    given === undefined || stored === undefined
      ? []
      : [
          ...(stored.startsWith('/') && !given.replace(/^\s+/, '').startsWith('/') ? ['corrections.slashAdded'] : []),
          ...(/\/\s*$/.test(given) && !stored.endsWith('/') ? ['corrections.slashRemoved'] : []),
        ]
  return said.length > 0 ? said.map((key) => t(key)).join(' ') : t('corrections.slashes')
}

const WIDE_LETTER = /(?![a-z])\p{L}/iu

const shortenedText = (t: Translate, { given = '', stored = '' }: CorrectedFrom): string =>
  t(WIDE_LETTER.test(`${given} ${stored}`.normalize('NFC')) ? 'corrections.shortenedWide' : 'corrections.shortened')

type RemovedMarkup = NonNullable<Correction['markup']>

const NAMED_MARKUP = 5

function codeText(t: Translate, markup: RemovedMarkup | undefined): string {
  const named = markup?.removed.slice(0, NAMED_MARKUP) ?? []
  if (markup === undefined || named.length === 0) return t('corrections.markupUnnamed')
  const names = named
    .map(({ element, attribute, count }) => {
      const name =
        attribute === undefined
          ? `<${element}>`
          : t('corrections.markupAttribute', { attribute, element: `<${element}>` })
      return count === 1 ? name : t('corrections.markupTimes', { name, n: count })
    })
    .join(', ')
  const rest = markup.total - named.reduce((sum, { count }) => sum + count, 0)
  return t('corrections.markup', { names: rest > 0 ? t('gaps.more', { places: names, n: rest }) : names })
}

function contentText(t: Translate, markup: RemovedMarkup | undefined, given: string | undefined): string {
  const loss = given === undefined ? null : cleaningLoss(given)
  if (loss !== null) return t('corrections.contentLost', { items: removedItems(t, loss) })
  if (markup === undefined || markup.removed.length === 0) return t('corrections.contentUnnamed')
  const items = reportedItems(t, markup.removed)
  const rest = markup.total - markup.removed.reduce((sum, { count }) => sum + count, 0)
  return t('corrections.content', { items: rest > 0 ? t('gaps.more', { places: items, n: rest }) : items })
}

function changeText(
  t: Translate,
  lang: string | undefined,
  change: CorrectionChange,
  removed: readonly string[],
  markup: RemovedMarkup | undefined,
  from: CorrectedFrom,
): string {
  if (change === 'edge-white-space') return t('corrections.edgeWhiteSpace')
  if (change === 'control-characters')
    return t(`corrections.controlCharacters_${pluralRule(lang, removed.length)}`, {
      names: removed.map((code) => characterName(t, code)).join(', '),
    })
  if (change === 'unicode-form') return t('corrections.unicodeForm')
  if (change === 'shortened') return shortenedText(t, from)
  if (change === 'disallowed-markup')
    return from.kind === 'file' ? codeText(t, markup) : contentText(t, markup, from.given)
  return addressForm(t, from)
}

/** The corrections of a value, in one line of a sentence each; `null` for a value that stays as it is given. */
export function correctionText(
  t: Translate,
  lang: string | undefined,
  { changes, removed = [], markup }: Pick<CorrectedValue, 'changes' | 'removed'> & Pick<SaidCorrection, 'markup'>,
  from: CorrectedFrom = {},
): string | null {
  return changes.length === 0
    ? null
    : changes.map((change) => changeText(t, lang, change, removed, markup, from)).join(' ')
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

function markupOf(value: unknown): RemovedMarkup | undefined {
  if (!isRecord(value) || !Array.isArray(value.removed) || typeof value.total !== 'number') return undefined
  const removed = value.removed.flatMap((one: unknown) =>
    isRecord(one) && typeof one.element === 'string' && typeof one.count === 'number'
      ? [
          {
            element: one.element,
            count: one.count,
            ...(typeof one.attribute === 'string' ? { attribute: one.attribute } : {}),
          },
        ]
      : [],
  )
  return { removed, total: value.total }
}

function correctionOf(value: unknown): SaidCorrection[] {
  if (!isRecord(value) || typeof value.path !== 'string' || !Array.isArray(value.changes)) return []
  const { path, written, changes, removed, locale } = value
  const known = CORRECTION_CHANGES.filter((change) => changes.includes(change))
  const codes = Array.isArray(removed) ? removed.filter((code): code is string => typeof code === 'string') : []
  if (known.length === 0) return []
  const correction: SaidCorrection = { path, changes: known }
  if (typeof written === 'string') correction.written = written
  if (codes.length > 0) correction.removed = codes
  if (typeof locale === 'string') correction.locale = locale
  const markup = markupOf(value.markup)
  if (markup !== undefined) correction.markup = markup
  return [correction]
}

/** What the server says it corrected in the values of a write; `null` for an answer that names nothing. */
export function correctionsOf(answer: unknown): SaidCorrections | null {
  const said = isRecord(answer) ? answer._corrected : undefined
  if (!isRecord(said) || !Array.isArray(said.corrections) || typeof said.total !== 'number') return null
  const corrections = said.corrections.flatMap(correctionOf)
  return corrections.length === 0 ? null : { corrections, total: Math.max(said.total, corrections.length) }
}

/** `answer` without the member that names corrections, which no form holds or sends back. */
export function withoutCorrections<T extends object>(answer: T): T {
  if (!('_corrected' in answer)) return answer
  const { _corrected: _said, ...rest } = answer
  return boundaryCast<T>(rest, 'json')
}

/** The texts `corrections` changed as they were sent in `body`, by the JSON Pointer of each. */
export function givenIn(body: unknown, { corrections }: SaidCorrections): Record<string, string> {
  const texts = corrections.map(
    ({ path }) =>
      [
        path,
        path
          .split('/')
          .slice(1)
          .reduce<unknown>((held, token) => (isRecord(held) ? held[token] : undefined), body),
      ] as const,
  )
  return Object.fromEntries(texts.flatMap(([path, text]) => (typeof text === 'string' ? [[path, text]] : [])))
}

/** The place of a corrected value in words, with where a form leads to and what the value is. */
export interface CorrectedPlace extends Omit<CorrectedFrom, 'stored'> {
  label: string
  pointer?: string
  /** Whether the place itself says what changed there, so that the notice only leads to it. */
  saidThere?: boolean
}

/** The corrections of an answer as a notice: a line for each of the first places with what changed there, unless the place says that itself, and how many more there are. */
export function correctionsNotice(
  t: Translate,
  lang: string | undefined,
  { corrections, total }: SaidCorrections,
  placeOf: (correction: SaidCorrection) => CorrectedPlace,
  lead = t('corrections.lead'),
): DisplayText {
  const places = listedPlaces(
    corrections.map((correction) => {
      const { label, pointer, saidThere, ...place } = placeOf(correction)
      const from =
        place.kind === undefined && correction.path.endsWith('/hash') ? { ...place, kind: 'anchor' as const } : place
      if (saidThere) return { label, ...(pointer === undefined ? {} : { pointer }) }
      return {
        label,
        cause:
          correctionText(t, lang, correction, {
            ...from,
            ...(correction.written === undefined ? {} : { stored: correction.written }),
          }) ?? '',
        ...(pointer === undefined ? {} : { pointer }),
      }
    }),
    total - corrections.length,
  )
  const links = places.links.filter(({ pointer }) => pointer !== undefined)
  return { message: lead, lines: placeLines(t, places), ...(links.length ? { places: links } : {}) }
}

/** `name` with its control characters, which show nothing, as their code points in brackets. */
export function visibleName(name: string): string {
  const found = controlCharactersIn(name)
  if (found.length === 0) return name
  let shown = ''
  let from = 0
  for (const { character, position } of found) {
    shown += `${name.slice(from, position)}[${character}]`
    from = position + 1
  }
  return shown + name.slice(from)
}
