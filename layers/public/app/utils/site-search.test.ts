import { readFileSync } from 'node:fs'
import MiniSearch from 'minisearch'
import { describe, expect, it } from 'vitest'
import {
  createSiteSearchIndex,
  normalizeSearchToken,
  parseSiteSearchFile,
  runSiteSearch,
  siteSearchHit,
  type SiteSearchEntry,
  type SiteSearchMatching,
  type SearchSegment,
} from './site-search'

const FIXTURE: unknown = JSON.parse(readFileSync(new URL('./__fixtures__/search-de.json', import.meta.url), 'utf8'))

const DEFAULTS: SiteSearchMatching = { prefix: true, fuzzy: 0.2, infix: true, boost: { title: 4, headings: 2, description: 1.5, text: 1 } }

function fixtureEntries(): SiteSearchEntry[] {
  const entries = parseSiteSearchFile(FIXTURE)
  if (entries === null) throw new Error('the fixture is not a search file')
  return entries
}

function entry(url: string, title: string, text: string): SiteSearchEntry {
  return { url, title, description: '', headings: [], text }
}

function search(query: string, matching: Partial<SiteSearchMatching> = {}, entries = fixtureEntries()) {
  const index = createSiteSearchIndex(MiniSearch, entries, 'de', normalizeSearchToken)
  return runSiteSearch(index, query, { ...DEFAULTS, ...matching }).map((match) => siteSearchHit(index, match, 80))
}

const urls = (query: string, matching: Partial<SiteSearchMatching> = {}, entries?: SiteSearchEntry[]) => search(query, matching, entries).map((hit) => hit.url)
const marked = (segments: SearchSegment[]) => segments.filter((segment) => segment.match).map((segment) => segment.text)
const joined = (segments: SearchSegment[]) => segments.map((segment) => segment.text).join('')

describe('parseSiteSearchFile', () => {
  it('reads every entry of a version 1 file and fills a missing description', () => {
    const entries = fixtureEntries()
    expect(entries.map((item) => item.url)).toEqual(['/', '/bauen/baugenehmigung', '/buergerbuero', '/formulare/e-mail', '/umwelt/muellabfuhr'])
    expect(entries[2]?.description).toBe('')
  })

  it('refuses another version and anything that is not a search file', () => {
    expect(parseSiteSearchFile({ version: 2, locale: 'de', entries: [] })).toBeNull()
    expect(parseSiteSearchFile({ version: 1 })).toBeNull()
    expect(parseSiteSearchFile('<!doctype html>')).toBeNull()
    expect(parseSiteSearchFile(null)).toBeNull()
  })

  it('ignores fields it does not know and leaves out an entry that points off the site', () => {
    const file = {
      version: 1,
      entries: ['/ok', 'https://example.org/', '//example.org/', '/\\example.org', 'javascript:alert(1)'].map((url) => ({ url, title: 't', headings: [], text: '', extra: 1 })),
    }
    expect(parseSiteSearchFile(file)?.map((item) => item.url)).toEqual(['/ok'])
  })
})

describe('normalizeSearchToken', () => {
  it('writes German umlauts out and drops other accents', () => {
    expect(normalizeSearchToken('Müll', 'de')).toBe('muell')
    expect(normalizeSearchToken('Straße', 'de-AT')).toBe('strasse')
    expect(normalizeSearchToken('Café', 'de')).toBe('cafe')
  })

  it('only drops the accent outside German', () => {
    expect(normalizeSearchToken('Müller', 'en')).toBe('muller')
    expect(normalizeSearchToken('Straße', 'en')).toBe('strasse')
  })
})

describe('matching', () => {
  it('finds a word with a typo', () => {
    expect(urls('Baugenemigung')).toEqual(['/bauen/baugenehmigung'])
  })

  it('finds a word by its start', () => {
    expect(urls('Meldebesch')).toEqual(['/buergerbuero'])
    expect(urls('Meldebesch', { prefix: false, fuzzy: false })).toEqual([])
  })

  it('finds an umlaut word in every spelling', () => {
    for (const query of ['Bürgerbüro', 'buergerbuero', 'BÜRGERBÜRO', 'burgerburo']) expect(urls(query)[0], query).toBe('/buergerbuero')
    expect(urls('Strasse')).toEqual(['/buergerbuero'])
  })

  it('finds a word inside a compound from four characters on', () => {
    expect(urls('Genehmigung', { fuzzy: false })).toEqual(['/bauen/baugenehmigung'])
    expect(urls('Genehmigung', { infix: false, fuzzy: false })).toEqual([])
    expect(urls('kalender', { fuzzy: false })).toEqual(['/umwelt/muellabfuhr'])
    expect(urls('end', { fuzzy: false })).toEqual([])
    expect(marked(search('Genehmigung', { fuzzy: false })[0]!.title)).toEqual(['Baugenehmigung'])
  })

  it('ranks an exact word and a word start above a word that only holds the query, whatever the field weights say', () => {
    const entries = [
      entry('/inside', 'Baugenehmigung', 'Baugenehmigung Baugenehmigung'),
      entry('/start', 'Sonstiges', 'Ein langer Text über vieles, am Ende Genehmigungsverfahren.'),
      entry('/exact', 'Sonstiges', 'Ein langer Text über vieles, am Ende die Genehmigung.'),
    ]
    const found = urls('Genehmigung', { fuzzy: false }, entries)
    expect(found.slice(0, 2).sort()).toEqual(['/exact', '/start'])
    expect(found[2]).toBe('/inside')
  })

  it('ranks a title hit before a text hit and breaks a tie by address', () => {
    const entries = [entry('/b', 'Sonstiges', 'Hafen'), entry('/c', 'Hafen', 'Sonstiges'), entry('/a', 'Sonstiges', 'Hafen')]
    expect(urls('Hafen', {}, entries)).toEqual(['/c', '/a', '/b'])
  })

  it('asks for every word and settles for any word only when none has all', () => {
    expect(urls('Bürgerbüro Säcke')).toEqual(['/umwelt/muellabfuhr'])
    expect(urls('Neubau Säcke').sort()).toEqual(['/bauen/baugenehmigung', '/umwelt/muellabfuhr'])
  })

  it('ranks by score when no page holds every word, so that filler words do not win', () => {
    expect(urls('Wann hat das Bürgerbüro geöffnet')[0]).toBe('/buergerbuero')
  })

  it('still puts a word found as it is above a word found inside another when no page holds every word', () => {
    const entries = [entry('/inside', 'Baugenehmigung', 'Baugenehmigung'), entry('/exact', 'x', 'Ein langer Text mit der Genehmigung am Ende.')]
    expect(urls('Genehmigung Zeppelin', { fuzzy: false }, entries)).toEqual(['/exact', '/inside'])
  })

  it('says how many words of the query a match lacks', () => {
    const index = createSiteSearchIndex(MiniSearch, fixtureEntries(), 'de', normalizeSearchToken)
    expect(runSiteSearch(index, 'Bürgerbüro Säcke', DEFAULTS).map((match) => match.missing)).toEqual([0])
    expect(runSiteSearch(index, 'Neubau Zeppelin', DEFAULTS).map((match) => match.missing)).toEqual([1])
  })

  it('finds nothing for an empty or unknown query', () => {
    expect(urls('  ?! ')).toEqual([])
    expect(urls('Zeppelin')).toEqual([])
  })
})

describe('highlighting', () => {
  it('marks the whole word of the original text, in the title and the excerpt', () => {
    const [own, , other] = search('buergerb')
    expect(marked(own!.title)).toEqual(['Bürgerbüro'])
    expect(joined(own!.title)).toBe('Bürgerbüro')
    expect(marked(other!.excerpt)).toEqual(['Bürgerbüro'])
  })

  it('cuts the excerpt around the match at word boundaries', () => {
    const text = `${'Vorne '.repeat(40)}Leuchtturm ${'hinten '.repeat(40)}`
    const [hit] = search('Leuchtturm', {}, [entry('/x', 'x', text)])
    const excerpt = joined(hit!.excerpt)
    expect(excerpt.startsWith('…Vorne ')).toBe(true)
    expect(excerpt.endsWith('hinten…')).toBe(true)
    expect(excerpt.length).toBeLessThanOrEqual(82)
    expect(marked(hit!.excerpt)).toEqual(['Leuchtturm'])
  })

  it('keeps the ellipsis apart from a full stop', () => {
    const [hit] = search('Leuchtturm', {}, [entry('/x', 'x', `Leuchtturm. ${'Ab. '.repeat(40)}`)])
    expect(joined(hit!.excerpt).endsWith('Ab. …')).toBe(true)
  })

  it('takes the description, then the start of the text, when only the title matches', () => {
    expect(joined(search('beantragen')[0]!.excerpt)).toBe('So stellen Sie einen Bauantrag')
    expect(joined(search('Verwaltung')[0]!.excerpt).startsWith('Schreiben Sie die Adresse')).toBe(true)
  })

  it('keeps markup in the file as text', () => {
    expect(joined(search('Anhänge')[0]!.excerpt)).toContain('<script>')
    expect(marked(search('script')[0]!.excerpt)).toEqual(['script'])
  })
})
