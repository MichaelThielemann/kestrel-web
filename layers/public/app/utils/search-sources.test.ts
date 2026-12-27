import MiniSearch from 'minisearch'
import { describe, expect, it } from 'vitest'
import type { DataItem } from '@michaelthielemann/kestrel-delivery-static/data-format'
import { searchSourcesOf, sourceEntries, withoutRepeatedPages, type CollectionSource } from './search-sources'
import { createSiteSearchIndex, normalizeSearchToken, runSiteSearch, type SiteSearchEntry } from './site-search'

const TEAM = { name: 'team', label: 'Team' }
const SOURCE = {
  data: '/_data/team/de.json',
  title: { path: 'name', kind: 'text' },
  text: [
    { path: 'role', kind: 'text' },
    { path: 'bio', kind: 'richtext' },
    { path: 'department.name', kind: 'text' },
  ],
  page: '/team',
  pageField: 'profile',
  anchor: 'team-{id}',
  anchored: ['ada'],
}
const PAGES = [{ url: '/team' }, { url: '/ada' }]

function sourceOf(source: Record<string, unknown> = {}): CollectionSource {
  const [found] = searchSourcesOf({ collections: [{ ...TEAM, source: { ...SOURCE, ...source } }] }, [TEAM])
  if (!found) throw new Error('the source was refused')
  return found
}

const person = (id: string, fields: Record<string, unknown> = {}): DataItem => ({
  id,
  name: id,
  role: null,
  bio: null,
  department: null,
  profile: null,
  ...fields,
})
const entriesOf = (items: DataItem[], source: Record<string, unknown> = {}): SiteSearchEntry[] =>
  sourceEntries(sourceOf(source), items, PAGES)

describe('searchSourcesOf', () => {
  it('reads the source of every named collection that has one', () => {
    expect(
      searchSourcesOf(
        {
          collections: [
            { name: 'pages', label: 'Seiten' },
            { ...TEAM, source: SOURCE },
          ],
        },
        [TEAM],
      ),
    ).toEqual([{ collection: TEAM, source: SOURCE }])
    expect(searchSourcesOf({}, [])).toEqual([])
  })

  it('leaves out a source it cannot read or that points off the site', () => {
    for (const broken of [{ data: '//example.org/x.json' }, { data: 7 }, { text: 'role' }, { title: 'name' }]) {
      expect(
        searchSourcesOf({ collections: [{ ...TEAM, source: { ...SOURCE, ...broken } }] }, [TEAM]),
        JSON.stringify(broken),
      ).toEqual([])
    }
  })
})

describe('sourceEntries', () => {
  it('takes the title and the texts of an entry, rich text without its markup and text as it is', () => {
    const [ada] = entriesOf([
      person('ada', {
        role: 'a < b',
        bio: '<p>Baut <em>Brücken</em> &amp; Stege</p>',
        department: { id: 'd', name: 'Tiefbau' },
      }),
    ])
    expect(ada).toEqual({
      key: 'team/ada',
      url: '/team#team-ada',
      title: 'ada',
      description: '',
      headings: [],
      text: 'a < b · Baut Brücken & Stege · Tiefbau',
      collection: TEAM,
    })
  })

  it('leads to the own page of an entry, or to its element on the page of the collection, also when that page shows it only on request', () => {
    const urls = entriesOf([person('ada'), person('ben'), person('cem', { profile: { id: 'p', _path: '/ada' } })]).map(
      ({ url }) => url,
    )
    expect(urls).toEqual(['/team#team-ada', '/team#team-ben', '/ada'])
  })

  it('names no element of a page that was delivered with none', () => {
    for (const anchored of [[], undefined])
      expect(entriesOf([person('ada')], { anchored }).map(({ url }) => url)).toEqual(['/team'])
  })

  it('leaves out an entry without a title and one whose page is not in the search', () => {
    expect(entriesOf([person('ada', { name: null }), person('ben', { name: '' })])).toEqual([])
    expect(entriesOf([person('ada', { profile: { id: 'p', _path: '/hidden' } })])).toEqual([])
    expect(entriesOf([person('ada')], { page: undefined })).toEqual([])
  })

  it('tells the language of a title and of texts that stand in for a missing translation, but not of texts in several', () => {
    const lang = (fields: Record<string, unknown>) =>
      entriesOf([person('ada', { role: 'Planung', ...fields })])[0]?.lang
    expect(lang({})).toBeUndefined()
    expect(lang({ _lang: { name: 'de', role: 'de' } })).toEqual({ title: 'de', text: 'de' })
    expect(lang({ _lang: { role: 'de' }, department: { id: 'd', name: 'Tiefbau', _lang: { name: 'de' } } })).toEqual({
      text: 'de',
    })
    expect(lang({ _lang: { role: 'de' }, department: { id: 'd', name: 'Civil engineering' } })).toBeUndefined()
  })

  it('names an entry of a collection that is a single by the label, and skips texts of a kind it does not know', () => {
    expect(
      entriesOf([person('hours', { role: 'Mo bis Fr' })], {
        title: undefined,
        text: [
          { path: 'role', kind: 'text' },
          { path: 'bio', kind: 'markdown' },
        ],
      }),
    ).toMatchObject([{ title: 'Team', text: 'Mo bis Fr' }])
    expect(entriesOf([person('ada')], { title: { path: 'name', kind: 'markdown' } })).toEqual([])
  })
})

describe('withoutRepeatedPages', () => {
  const page = (title: string, text: string, headings: string[] = []): SiteSearchEntry => ({
    url: '/team',
    title,
    description: '',
    headings,
    text,
  })

  async function found(query: string, entries: SiteSearchEntry[]): Promise<string[]> {
    const index = await createSiteSearchIndex(MiniSearch, entries, 'de', normalizeSearchToken)
    const matching = {
      prefix: true,
      fuzzy: 0.2,
      infix: true,
      boost: { title: 4, headings: 2, description: 1.5, text: 1 },
    }
    return withoutRepeatedPages(index, runSiteSearch(index, query, matching))
      .map(({ entry }) => entry.key ?? entry.url)
      .sort()
  }

  it('drops the page that only lists the entries that were found', async () => {
    const entries = [
      page('Wir', 'Ada Planung Ben Hochbau', ['Ada', 'Ben']),
      ...entriesOf([person('ada', { role: 'Planung' }), person('ben', { role: 'Hochbau' })]),
    ]
    expect(await found('Planung', entries)).toEqual(['team/ada'])
    expect(await found('Ada', entries)).toEqual(['team/ada'])
  })

  it('keeps a page found by its title or description', async () => {
    const entries = [page('Planung', 'Ada Planung'), ...entriesOf([person('ada', { role: 'Planung' })])]
    expect(await found('Planung', entries)).toEqual(['/team', 'team/ada'])
    const described = [
      { ...page('Wir', 'Ada Planung'), description: 'Unsere Planung' },
      ...entriesOf([person('ada', { role: 'Planung' })]),
    ]
    expect(await found('Planung', described)).toEqual(['/team', 'team/ada'])
  })

  it('keeps a page that holds a word no entry on it holds', async () => {
    const entries = [
      page('Wir', 'Ada Planung Ben Hochbau'),
      ...entriesOf([person('ada', { role: 'Planung' }), person('ben', { role: 'Hochbau' })]),
    ]
    expect(await found('Ada Hochbau', entries)).toEqual(['/team'])
  })

  it('keeps a page whose own word only resembles the one of an entry on it', async () => {
    const entries = [
      page('Wir', 'Unsere Preise Ada Preisträgerin'),
      ...entriesOf([person('ada', { role: 'Preisträgerin' })]),
    ]
    expect(await found('Preis', entries)).toEqual(['/team', 'team/ada'])
  })

  it('drops a page whose words stand in several of its entries, also in one the search did not find', async () => {
    const entries = [
      page('Wir', 'Ada Planung Ben Planer'),
      ...entriesOf([person('ada', { role: 'Planung' }), person('ben', { role: 'Planer' })]),
    ]
    expect(await found('Plan', entries)).toEqual(['team/ada', 'team/ben'])
    expect(await found('Ada Plan', entries)).toEqual(['team/ada'])
  })

  it('keeps a page when the entry that was found leads elsewhere', async () => {
    const entries = [
      page('Wir', 'Ada Planung'),
      ...entriesOf([person('ada', { role: 'Planung', profile: { id: 'p', _path: '/ada' } })]),
    ]
    expect(await found('Planung', entries)).toEqual(['/team', 'team/ada'])
  })
})
