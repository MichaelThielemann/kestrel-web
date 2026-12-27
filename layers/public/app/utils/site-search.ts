import type MiniSearch from 'minisearch'
import type { SearchResult } from 'minisearch'

/** A piece of a title or an excerpt; `match` says whether it is a word the query found. */
export interface SearchSegment {
  text: string
  match: boolean
}

/** A collection a visitor can tell hits by, with its name in the language of the search. */
export interface SiteSearchCollection {
  name: string
  label: string
}

export interface SiteSearchHit {
  /** Tells the hit from every other one of the search. */
  key: string
  /** The path of the page from the root of the site. */
  url: string
  /** `null` while the search index names no collections. */
  collection: SiteSearchCollection | null
  title: SearchSegment[]
  excerpt: SearchSegment[]
  /** The language of the title and of the excerpt where it is another than the one searched, for their `lang` attribute. */
  lang: { title?: string; excerpt?: string }
  score: number
}

export interface SiteSearchEntry {
  url: string
  /** Tells entries with the same address apart; the address itself when absent. */
  key?: string
  collection?: SiteSearchCollection
  title: string
  description: string
  headings: string[]
  text: string
  lang?: { title?: string; text?: string }
}

/** What a search index file holds. */
export interface SiteSearchFile {
  collections: SiteSearchCollection[]
  entries: SiteSearchEntry[]
}

export interface SiteSearchBoost {
  title: number
  headings: number
  description: number
  text: number
}

export interface SiteSearchMatching {
  prefix: boolean
  fuzzy: number | false
  infix: boolean
  boost: SiteSearchBoost
}

export type SiteSearchNormalize = (token: string, locale: string) => string

export interface SiteSearchIndex {
  engine: MiniSearch<SiteSearchDocument>
  entries: readonly SiteSearchEntry[]
  vocabulary: ReadonlySet<string>
  locale: string
  normalize: SiteSearchNormalize
}

export interface SiteSearchMatch {
  entry: SiteSearchEntry
  /** Its place among the entries of the index. */
  position: number
  score: number
  terms: ReadonlySet<string>
  /** How many words of the query the entry does not hold. */
  missing: number
  /** The words of the query it holds, by their place in the query. */
  words: ReadonlySet<number>
  /** Whether a word was found in its title or description. */
  named: boolean
}

interface SiteSearchDocument {
  id: number
  title: string
  headings: string
  description: string
  text: string
}

const PREFIX_FROM = 2
const FUZZY_FROM = 4
const INFIX_FROM = 4
const INFIX_WORDS = 50
const INFIX_WEIGHT = 0.4

const TOKEN = /[\p{L}\p{N}][\p{L}\p{M}\p{N}]*/gu
const GERMAN: Readonly<Record<string, string>> = { ä: 'ae', ö: 'oe', ü: 'ue' }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Whether `url` is a path from the root of the site, which leads to no other host. */
export function isSitePath(url: string): boolean {
  return url.startsWith('/') && url[1] !== '/' && url[1] !== '\\'
}

function toCollection(value: unknown): SiteSearchCollection | null {
  if (!isRecord(value) || typeof value.name !== 'string' || typeof value.label !== 'string') return null
  return { name: value.name, label: value.label }
}

function toEntry(value: unknown, collections: readonly SiteSearchCollection[]): SiteSearchEntry | null {
  if (!isRecord(value)) return null
  const { url, title, description = '', headings, text } = value
  if (
    typeof url !== 'string' ||
    !isSitePath(url) ||
    typeof title !== 'string' ||
    typeof description !== 'string' ||
    typeof text !== 'string' ||
    !Array.isArray(headings)
  )
    return null
  return {
    url,
    title,
    description,
    headings: headings.filter((heading): heading is string => typeof heading === 'string'),
    text,
    collection: collections.find(({ name }) => name === value.collection),
  }
}

/** What a parsed search index file holds, or `null` when it is not a version 1 file. */
export function parseSiteSearchFile(value: unknown): SiteSearchFile | null {
  if (!isRecord(value) || value.version !== 1 || !Array.isArray(value.entries)) return null
  const collections = (Array.isArray(value.collections) ? value.collections : [])
    .map(toCollection)
    .filter((collection) => collection !== null)
  return {
    collections,
    entries: value.entries.map((entry) => toEntry(entry, collections)).filter((entry) => entry !== null),
  }
}

/** The form a word is compared in: lower case, `ß` as `ss`, for German `ä`, `ö`, `ü` written out, other accents dropped. */
export function normalizeSearchToken(token: string, locale: string): string {
  let word = token.normalize('NFC').toLowerCase().replaceAll('ß', 'ss')
  if (locale.split('-')[0] === 'de') word = word.replace(/[äöü]/g, (letter) => GERMAN[letter] ?? letter)
  return word.normalize('NFD').replace(/\p{M}/gu, '')
}

function words(text: string): string[] {
  return text.match(TOKEN) ?? []
}

const INDEX_CHUNK = 10

/** Builds the in-memory index over `entries` with the given `MiniSearch` class, a few entries at a time so the page stays responsive. */
export async function createSiteSearchIndex(
  Engine: typeof MiniSearch,
  entries: readonly SiteSearchEntry[],
  locale: string,
  normalize: SiteSearchNormalize,
): Promise<SiteSearchIndex> {
  const vocabulary = new Set<string>()
  const engine = new Engine<SiteSearchDocument>({
    fields: ['title', 'headings', 'description', 'text'],
    tokenize: words,
    processTerm: (token) => {
      const term = normalize(token, locale)
      if (term === '') return null
      vocabulary.add(term)
      return term
    },
  })
  await engine.addAllAsync(
    entries.map((entry, id) => ({
      id,
      title: entry.title,
      headings: entry.headings.join(' '),
      description: entry.description,
      text: entry.text,
    })),
    { chunkSize: INDEX_CHUNK },
  )
  return { engine, entries, vocabulary, locale, normalize }
}

interface WordMatch {
  score: number
  start: boolean
  terms: string[]
  named: boolean
}

const AS_IS = { tokenize: (term: string): string[] => [term], processTerm: (term: string): string => term }

/** The entries that hold `term`, a word in the form the index compares. */
export function entriesWith({ engine, entries }: SiteSearchIndex, term: string): SiteSearchEntry[] {
  return engine.search(term, AS_IS).flatMap(({ id }) => entries[Number(id)] ?? [])
}

const isNamed = (result: SearchResult): boolean =>
  Object.values(result.match).some((fields) => fields.includes('title') || fields.includes('description'))

function matchWord(index: SiteSearchIndex, word: string, matching: SiteSearchMatching): Map<number, WordMatch> {
  const prefix = matching.prefix && word.length >= PREFIX_FROM
  const asIs = { ...AS_IS, boost: { ...matching.boost } }
  const found = new Map<number, WordMatch>()
  for (const result of index.engine.search(word, {
    ...asIs,
    prefix,
    fuzzy: word.length >= FUZZY_FROM ? matching.fuzzy : false,
  })) {
    const start = result.terms.some((term) => term === word || (prefix && term.startsWith(word)))
    found.set(Number(result.id), { score: result.score, start, terms: [...result.terms], named: isNamed(result) })
  }
  if (!matching.infix || word.length < INFIX_FROM) return found

  const holding = [...index.vocabulary]
    .filter((term) => term.indexOf(word) > 0)
    .sort((a, b) => a.length - b.length || (a < b ? -1 : 1))
    .slice(0, INFIX_WORDS)
  const inside = new Map<number, Omit<WordMatch, 'start'>>()
  for (const term of holding) {
    for (const result of index.engine.search(term, asIs)) {
      const id = Number(result.id)
      const known = inside.get(id)
      inside.set(id, {
        score: Math.max(known?.score ?? 0, result.score),
        terms: [...(known?.terms ?? []), term],
        named: known?.named === true || isNamed(result),
      })
    }
  }
  for (const [id, extra] of inside) {
    const direct = found.get(id)
    found.set(id, {
      score: (direct?.score ?? 0) + extra.score * INFIX_WEIGHT,
      start: direct?.start ?? false,
      terms: [...(direct?.terms ?? []), ...extra.terms],
      named: direct?.named === true || extra.named,
    })
  }
  return found
}

function comparePlace(a: SiteSearchEntry, b: SiteSearchEntry): number {
  const listed = Number(a.key !== undefined) - Number(b.key !== undefined)
  if (listed !== 0 || a.key !== undefined || a.url === b.url) return listed
  return a.url < b.url ? -1 : 1
}

/**
 * The entries that match `query`, best first. A page has to hold every word, or any word when none holds all. A page
 * that holds the words as they are or as word starts ranks above one that only holds them inside a word or misspelt;
 * among pages that lack a word, one such word is enough for that, and the score decides. `among` leaves entries out by
 * their place in the index, as if it did not hold them.
 */
export function runSiteSearch(
  index: SiteSearchIndex,
  query: string,
  matching: SiteSearchMatching,
  among: (position: number) => boolean = () => true,
): SiteSearchMatch[] {
  const queried = [
    ...new Set(
      words(query)
        .map((token) => index.normalize(token, index.locale))
        .filter((word) => word !== ''),
    ),
  ]
  const perWord = queried.map((word) => matchWord(index, word, matching))
  const ids = new Set(perWord.flatMap((matches) => [...matches.keys()]).filter(among))
  const all = [...ids].map((id) => {
    const matches = perWord.map((byId) => byId.get(id)).filter((match) => match !== undefined)
    return {
      entry: index.entries[id]!,
      position: id,
      score: matches.reduce((sum, match) => sum + match.score, 0),
      terms: new Set(matches.flatMap((match) => match.terms)),
      missing: queried.length - matches.length,
      words: new Set(perWord.flatMap((byId, word) => (byId.has(id) ? [word] : []))),
      named: matches.some((match) => match.named),
      loose: matches.filter((match) => !match.start).length,
    }
  })
  const complete = all.filter((match) => match.missing === 0)
  const partly = complete.length === 0
  const rank = (match: { loose: number; missing: number }): number =>
    partly ? Number(match.loose === queried.length - match.missing) : match.loose
  return (partly ? all : complete)
    .sort((a, b) => rank(a) - rank(b) || b.score - a.score || comparePlace(a.entry, b.entry) || a.position - b.position)
    .map(({ loose: _loose, ...match }) => match)
}

interface Span {
  start: number
  end: number
  term: string
}

function matchedSpans(index: SiteSearchIndex, text: string, terms: ReadonlySet<string>): Span[] {
  const spans: Span[] = []
  for (const found of text.matchAll(TOKEN)) {
    const term = index.normalize(found[0], index.locale)
    if (terms.has(term)) spans.push({ start: found.index, end: found.index + found[0].length, term })
  }
  return spans
}

function segments(text: string, spans: readonly Span[], from: number, to: number): SearchSegment[] {
  const parts: SearchSegment[] = []
  let at = from
  for (const span of spans) {
    if (span.start < from || span.end > to) continue
    if (span.start > at) parts.push({ text: text.slice(at, span.start), match: false })
    parts.push({ text: text.slice(span.start, span.end), match: true })
    at = span.end
  }
  if (to > at) parts.push({ text: text.slice(at, to), match: false })
  return parts
}

function densest(spans: readonly Span[], length: number): Span {
  let best = spans[0]!
  let most = 0
  for (const span of spans) {
    const terms = new Set(
      spans.filter((other) => other.start >= span.start && other.end <= span.start + length).map((other) => other.term),
    ).size
    if (terms > most) [best, most] = [span, terms]
  }
  return best
}

function cutAt(text: string, position: number): number {
  const code = text.charCodeAt(position)
  return code >= 0xdc00 && code <= 0xdfff ? position - 1 : position
}

function excerptWindow(text: string, spans: readonly Span[], length: number): [number, number] {
  if (text.length <= length) return [0, text.length]
  const anchor = spans.length > 0 ? densest(spans, length) : undefined
  let from = anchor ? Math.max(0, Math.min(anchor.start - Math.floor(length / 4), text.length - length)) : 0
  if (from > 0) {
    const space = text.indexOf(' ', from - 1)
    from = space >= 0 && space < anchor!.start ? space + 1 : anchor!.start
  }
  let to = Math.min(text.length, from + length)
  if (to < text.length) {
    const space = text.lastIndexOf(' ', to)
    to = space > (anchor?.end ?? from) - 1 ? space : cutAt(text, to)
  }
  return [from, to]
}

function excerptOf(index: SiteSearchIndex, match: SiteSearchMatch, length: number): SearchSegment[] {
  const { entry, terms } = match
  let text = entry.description || entry.text
  let spans: Span[] = []
  for (const source of [entry.text, entry.description, entry.headings.join(' · ')]) {
    const found = matchedSpans(index, source, terms)
    if (found.length === 0) continue
    ;[text, spans] = [source, found]
    break
  }
  const [from, to] = excerptWindow(text, spans, length)
  const parts = segments(text, spans, from, to)
  if (from > 0) parts.unshift({ text: '…', match: false })
  if (to < text.length) parts.push({ text: /[.!?]$/.test(text.slice(from, to)) ? ' …' : '…', match: false })
  return parts
}

/** The whole of `text` as segments, with the words among `terms` marked. */
export function markTerms(index: SiteSearchIndex, text: string, terms: ReadonlySet<string>): SearchSegment[] {
  return segments(text, matchedSpans(index, text, terms), 0, text.length)
}

const MARKUP = /(<(?:"[^"]*"?|'[^']*'?|[^'">])*>?|&[^\s;&]{1,31};)/

/** The rich text `html` with the words among `terms` in `<mark>`. It is as safe as `html` was: only text outside of tags is touched. */
export function markHtml(index: SiteSearchIndex, html: string, terms: ReadonlySet<string>): string {
  return html
    .split(MARKUP)
    .map((part, position) =>
      position % 2 === 1
        ? part
        : markTerms(index, part, terms)
            .map(({ text, match }) => (match ? `<mark>${text}</mark>` : text))
            .join(''),
    )
    .join('')
}

/** A match as the segments a page renders: the title and an excerpt of about `excerptLength` characters. */
export function siteSearchHit(index: SiteSearchIndex, match: SiteSearchMatch, excerptLength: number): SiteSearchHit {
  const { title, url, key = url, collection = null, lang } = match.entry
  return {
    key,
    url,
    collection,
    title: markTerms(index, title, match.terms),
    excerpt: excerptOf(index, match, excerptLength),
    lang: { ...(lang?.title && { title: lang.title }), ...(lang?.text && { excerpt: lang.text }) },
    score: match.score,
  }
}
