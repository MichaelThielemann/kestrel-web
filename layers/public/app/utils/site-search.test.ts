import { readFileSync } from 'node:fs'
import MiniSearch from 'minisearch'
import { describe, expect, it } from 'vitest'
import {
  createSiteSearchIndex,
  markHtml,
  normalizeSearchToken,
  parseSiteSearchFile,
  runSiteSearch,
  siteSearchHit,
  type SiteSearchEntry,
  type SiteSearchMatching,
  type SearchSegment,
} from './site-search'

const FIXTURE: unknown = JSON.parse(readFileSync(new URL('./__fixtures__/search-de.json', import.meta.url), 'utf8'))

const DEFAULTS: SiteSearchMatching = {
  prefix: true,
  fuzzy: 0.2,
  infix: true,
  boost: { title: 4, headings: 2, description: 1.5, text: 1 },
}

function fixtureEntries(): SiteSearchEntry[] {
  const file = parseSiteSearchFile(FIXTURE)
  if (file === null) throw new Error('the fixture is not a search file')
  return file.entries
}

function entry(url: string, title: string, text: string): SiteSearchEntry {
  return { url, title, description: '', headings: [], text }
}

async function search(query: string, matching: Partial<SiteSearchMatching> = {}, entries = fixtureEntries()) {
  const index = await createSiteSearchIndex(MiniSearch, entries, 'de', normalizeSearchToken)
  return runSiteSearch(index, query, { ...DEFAULTS, ...matching }).map((match) => siteSearchHit(index, match, 80))
}

const urls = async (query: string, matching: Partial<SiteSearchMatching> = {}, entries?: SiteSearchEntry[]) =>
  (await search(query, matching, entries)).map((hit) => hit.url)
const marked = (segments: SearchSegment[]) => segments.filter((segment) => segment.match).map((segment) => segment.text)
const joined = (segments: SearchSegment[]) => segments.map((segment) => segment.text).join('')

describe('parseSiteSearchFile', () => {
  it('reads every entry of a version 1 file and fills a missing description', () => {
    const entries = fixtureEntries()
    expect(entries.map((item) => item.url)).toEqual([
      '/',
      '/bauen/baugenehmigung',
      '/buergerbuero',
      '/formulare/e-mail',
      '/umwelt/muellabfuhr',
    ])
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
      entries: ['/ok', 'https://example.org/', '//example.org/', '/\\example.org', 'javascript:alert(1)'].map(
        (url) => ({ url, title: 't', headings: [], text: '', extra: 1 }),
      ),
    }
    expect(parseSiteSearchFile(file)?.entries.map((item) => item.url)).toEqual(['/ok'])
  })

  it('reads the names of the collections and which one a page belongs to', () => {
    const page = (url: string, collection?: unknown) => ({ url, title: 't', headings: [], text: '', collection })
    const file = parseSiteSearchFile({
      version: 1,
      collections: [
        { name: 'pages', label: 'Seiten' },
        { name: 'blog', label: 'Blog', later: true },
        { name: 'team' },
        null,
      ],
      entries: [page('/', 'pages'), page('/b', 'blog'), page('/c', 'team'), page('/d'), page('/e', 7)],
    })
    expect(file?.collections).toEqual([
      { name: 'pages', label: 'Seiten' },
      { name: 'blog', label: 'Blog' },
    ])
    expect(file?.entries.map((item) => item.collection?.name)).toEqual([
      'pages',
      'blog',
      undefined,
      undefined,
      undefined,
    ])
  })

  it('names no collection for a file without them', () => {
    expect(parseSiteSearchFile(FIXTURE)?.collections).toEqual([])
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

describe('building the index', () => {
  it('yields to the page between chunks of entries', async () => {
    const entries = Array.from({ length: 45 }, (_, index) => entry(`/p${index}`, 'Hafen', 'Kai'))
    const order: string[] = []
    setTimeout(() => order.push('page'), 0)
    await createSiteSearchIndex(MiniSearch, entries, 'de', normalizeSearchToken).then(() => order.push('built'))
    expect(order).toEqual(['page', 'built'])
  })
})

describe('matching', () => {
  it('finds a word with a typo', async () => {
    expect(await urls('Baugenemigung')).toEqual(['/bauen/baugenehmigung'])
  })

  it('finds a word by its start', async () => {
    expect(await urls('Meldebesch')).toEqual(['/buergerbuero'])
    expect(await urls('Meldebesch', { prefix: false, fuzzy: false })).toEqual([])
  })

  it('finds an umlaut word in every spelling', async () => {
    for (const query of ['Bürgerbüro', 'buergerbuero', 'BÜRGERBÜRO', 'burgerburo'])
      expect((await urls(query))[0], query).toBe('/buergerbuero')
    expect(await urls('Strasse')).toEqual(['/buergerbuero'])
  })

  it('finds a word inside a compound from four characters on', async () => {
    expect(await urls('Genehmigung', { fuzzy: false })).toEqual(['/bauen/baugenehmigung'])
    expect(await urls('Genehmigung', { infix: false, fuzzy: false })).toEqual([])
    expect(await urls('kalender', { fuzzy: false })).toEqual(['/umwelt/muellabfuhr'])
    expect(await urls('end', { fuzzy: false })).toEqual([])
    expect(marked((await search('Genehmigung', { fuzzy: false }))[0]!.title)).toEqual(['Baugenehmigung'])
  })

  it('ranks an exact word and a word start above a word that only holds the query, whatever the field weights say', async () => {
    const entries = [
      entry('/inside', 'Baugenehmigung', 'Baugenehmigung Baugenehmigung'),
      entry('/start', 'Sonstiges', 'Ein langer Text über vieles, am Ende Genehmigungsverfahren.'),
      entry('/exact', 'Sonstiges', 'Ein langer Text über vieles, am Ende die Genehmigung.'),
    ]
    const found = await urls('Genehmigung', { fuzzy: false }, entries)
    expect(found.slice(0, 2).sort()).toEqual(['/exact', '/start'])
    expect(found[2]).toBe('/inside')
  })

  it('ranks a title hit before a text hit and breaks a tie by address', async () => {
    const entries = [
      entry('/b', 'Sonstiges', 'Hafen'),
      entry('/c', 'Hafen', 'Sonstiges'),
      entry('/a', 'Sonstiges', 'Hafen'),
    ]
    expect(await urls('Hafen', {}, entries)).toEqual(['/c', '/a', '/b'])
  })

  it('breaks a tie of entries without a page by their place in the data file, after the pages', async () => {
    const listed = (id: string) => ({ ...entry(`/team#${id}`, 'Hafen', 'Kai'), key: `team/${id}` })
    expect(await urls('Hafen', {}, [entry('/z', 'Hafen', 'Kai'), listed('c'), listed('a'), listed('b')])).toEqual([
      '/z',
      '/team#c',
      '/team#a',
      '/team#b',
    ])
  })

  it('asks for every word and settles for any word only when none has all', async () => {
    expect(await urls('Bürgerbüro Säcke')).toEqual(['/umwelt/muellabfuhr'])
    expect((await urls('Neubau Säcke')).sort()).toEqual(['/bauen/baugenehmigung', '/umwelt/muellabfuhr'])
  })

  it('ranks by score when no page holds every word, so that filler words do not win', async () => {
    expect((await urls('Wann hat das Bürgerbüro geöffnet'))[0]).toBe('/buergerbuero')
  })

  it('still puts a word found as it is above a word found inside another when no page holds every word', async () => {
    const entries = [
      entry('/inside', 'Baugenehmigung', 'Baugenehmigung'),
      entry('/exact', 'x', 'Ein langer Text mit der Genehmigung am Ende.'),
    ]
    expect(await urls('Genehmigung Zeppelin', { fuzzy: false }, entries)).toEqual(['/exact', '/inside'])
  })

  it('says how many words of the query a match lacks', async () => {
    const index = await createSiteSearchIndex(MiniSearch, fixtureEntries(), 'de', normalizeSearchToken)
    expect(runSiteSearch(index, 'Bürgerbüro Säcke', DEFAULTS).map((match) => match.missing)).toEqual([0])
    expect(runSiteSearch(index, 'Neubau Zeppelin', DEFAULTS).map((match) => match.missing)).toEqual([1])
  })

  it('finds nothing for an empty or unknown query', async () => {
    expect(await urls('  ?! ')).toEqual([])
    expect(await urls('Zeppelin')).toEqual([])
  })
})

describe('highlighting', () => {
  it('marks the whole word of the original text, in the title and the excerpt', async () => {
    const [own, , other] = await search('buergerb')
    expect(marked(own!.title)).toEqual(['Bürgerbüro'])
    expect(joined(own!.title)).toBe('Bürgerbüro')
    expect(marked(other!.excerpt)).toEqual(['Bürgerbüro'])
  })

  it('cuts the excerpt around the match at word boundaries', async () => {
    const text = `${'Vorne '.repeat(40)}Leuchtturm ${'hinten '.repeat(40)}`
    const [hit] = await search('Leuchtturm', {}, [entry('/x', 'x', text)])
    const excerpt = joined(hit!.excerpt)
    expect(excerpt.startsWith('…Vorne ')).toBe(true)
    expect(excerpt.endsWith('hinten…')).toBe(true)
    expect(excerpt.length).toBeLessThanOrEqual(82)
    expect(marked(hit!.excerpt)).toEqual(['Leuchtturm'])
  })

  it('keeps the ellipsis apart from a full stop', async () => {
    const [hit] = await search('Leuchtturm', {}, [entry('/x', 'x', `Leuchtturm. ${'Ab. '.repeat(40)}`)])
    expect(joined(hit!.excerpt).endsWith('Ab. …')).toBe(true)
  })

  it('takes the description, then the start of the text, when only the title matches', async () => {
    expect(joined((await search('beantragen'))[0]!.excerpt)).toBe('So stellen Sie einen Bauantrag')
    expect(joined((await search('Verwaltung'))[0]!.excerpt).startsWith('Schreiben Sie die Adresse')).toBe(true)
  })

  it('keeps markup in the file as text', async () => {
    expect(joined((await search('Anhänge'))[0]!.excerpt)).toContain('<script>')
    expect(marked((await search('script'))[0]!.excerpt)).toEqual(['script'])
  })
})

describe('markHtml', () => {
  const terms = new Set([normalizeSearchToken('Gebäude', 'de')])

  it('marks a word of the text, and nothing inside of a tag', async () => {
    const index = await createSiteSearchIndex(MiniSearch, [entry('/', 'Gebäude', '')], 'de', normalizeSearchToken)
    expect(markHtml(index, '<p title="Gebäude > Gebäude">Gebäude &amp; mehr</p>', terms)).toBe(
      '<p title="Gebäude > Gebäude"><mark>Gebäude</mark> &amp; mehr</p>',
    )
    expect(markHtml(index, 'Gebäude <a title="Gebäude', terms)).toBe('<mark>Gebäude</mark> <a title="Gebäude')
  })

  it('reads a text of many tags that do not end in the time its length takes', async () => {
    const index = await createSiteSearchIndex(MiniSearch, [entry('/', 'Gebäude', '')], 'de', normalizeSearchToken)
    const before = process.cpuUsage()
    markHtml(index, '<'.repeat(1 << 16), terms)
    const { user, system } = process.cpuUsage(before)
    expect((user + system) / 1000).toBeLessThan(500)
  })
})
