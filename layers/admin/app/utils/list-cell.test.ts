import { describe, expect, it } from 'vitest'
import { ADMIN_DATE_TIME } from './date-format'
import { cellDisplay, columnLabel } from './list-cell'
import { listColumns, sortableKeys } from './list-columns'
import { recordTitle, titleOf } from './record-title'
import type { AdminCollection, SerializedCollection } from '#kestrel-admin/types/kestrel'

const path = { key: 'path', labelKey: 'list.col.path', sortable: false } as const

describe('the updatedAt column', () => {
  const updatedAt = { key: 'updatedAt', labelKey: 'list.col.updatedAt', sortable: true } as const
  const row = { updatedAt: Date.UTC(2026, 10, 20, 10, 15) }

  it('writes the date in the admin language and leaves the content language to the path', () => {
    const de = cellDisplay(updatedAt, row, 'en', 'de')
    const en = cellDisplay(updatedAt, row, 'en', 'en')
    expect(de).toMatch(/^20\.11\.2026/)
    expect(en).toMatch(/^Nov 20, 2026/)
  })

  it('writes the same date as the shared admin formatter, so every table reads alike', () => {
    expect(cellDisplay(updatedAt, row, 'en', 'de')).toBe(
      new Intl.DateTimeFormat('de', ADMIN_DATE_TIME).format(new Date(row.updatedAt)),
    )
  })

  it('is left out where the account does not see when an entry was stored, and not sorted by', () => {
    const pages: AdminCollection = {
      name: 'pages',
      mode: 'multi',
      translatable: true,
      routed: true,
      published: true,
      hasSlug: true,
      seo: false,
      status: false,
      layoutField: false,
      blocks: { enabled: false },
      editor: 'fields',
      nav: true,
      placement: 'rail',
      capabilities: {},
      versionHidden: true,
      fields: { title: { type: 'text', label: 'Title', required: false, unique: false } },
    }
    expect(listColumns(pages).map((column) => column.key)).toEqual(['title', 'path'])
    expect(sortableKeys(pages).has('updatedAt')).toBe(false)
  })

  it('keeps a bad admin language tag from breaking the list', () => {
    expect(cellDisplay(updatedAt, row, 'en', 'not a tag')).toMatch(/^Nov 20, 2026/)
  })
})

describe('the path column', () => {
  it("shows the row's path in the list's locale", () => {
    expect(cellDisplay(path, { _paths: { de: '/ueber-uns/team', en: '/en/about-us/team' } }, 'en')).toBe(
      '/en/about-us/team',
    )
  })

  it('stays empty where the page has no path in that locale', () => {
    expect(cellDisplay(path, { _paths: { de: '/ueber-uns', en: null } }, 'en')).toBe('')
  })

  it('reads the single path of a model without locales', () => {
    expect(cellDisplay(path, { _paths: { '': '/about' } }, 'en')).toBe('/about')
  })

  it('replaces the slug column for a routed collection', () => {
    const routed: SerializedCollection = {
      name: 'pages',
      mode: 'multi',
      translatable: true,
      routed: true,
      published: true,
      hasSlug: true,
      seo: false,
      status: false,
      layoutField: false,
      blocks: { enabled: false },
      editor: 'fields',
      nav: true,
      placement: 'rail',
      fields: { title: { type: 'text', label: 'Title', required: false, unique: false } },
    }
    expect(listColumns(routed).map((c) => c.key)).toEqual(['title', 'path', 'updatedAt'])
    expect(listColumns({ ...routed, routed: false }).map((c) => c.key)).toEqual(['title', 'slug', 'updatedAt'])
  })
})

describe('the name column', () => {
  const text = (label: string) => ({
    type: 'text' as const,
    label: { en: label, de: `${label} (de)` },
    required: false,
    unique: false,
  })
  const people: SerializedCollection = {
    name: 'people',
    mode: 'multi',
    translatable: true,
    routed: false,
    published: false,
    hasSlug: false,
    seo: false,
    status: false,
    layoutField: false,
    blocks: { enabled: false },
    editor: 'fields',
    nav: true,
    placement: 'rail',
    fields: {
      age: { type: 'number', required: false, unique: false },
      fullName: text('Full name'),
      role: text('Role'),
    },
  }
  const t = (key: string) => key

  it('comes first in a collection without a title and names the record by the field its editor shows', () => {
    const [name] = listColumns(people)
    expect(name).toMatchObject({ key: 'title', field: 'fullName', sortable: true })
    expect(cellDisplay(name!, { fullName: 'Ada', role: 'Lead' })).toBe('Ada')
    expect(titleOf(name!.field, { fullName: '<p>Ada <em>L.</em></p>' })).toBe('Ada L.')
  })

  it('is headed by the label of that field, and by the word for a title where the field is the title', () => {
    const { fullName, ...rest } = people.fields
    expect(columnLabel(listColumns(people)[0]!, t, 'de')).toBe('Full name (de)')
    expect(
      columnLabel(
        listColumns({ ...people, fields: { ...rest, firstName: { ...fullName!, label: undefined } } })[0]!,
        t,
        'de',
      ),
    ).toBe('Role (de)')
    expect(
      columnLabel(listColumns({ ...people, fields: { firstName: { ...fullName!, label: undefined } } })[0]!, t, 'de'),
    ).toBe('First Name')
    expect(
      columnLabel(listColumns({ ...people, fields: { ...people.fields, title: text('Heading') } })[0]!, t, 'de'),
    ).toBe('list.col.title')
  })

  it('sorts by the field it shows', () => {
    expect([...sortableKeys(people)]).toEqual(['fullName', 'updatedAt'])
  })

  it('shows the address where the account sees no title, once and headed as the name', () => {
    const columns = listColumns({
      ...people,
      hasSlug: true,
      fields: { slug: { type: 'slug', required: true, unique: true } },
    })
    expect(columns.map((column) => [column.key, column.field])).toEqual([
      ['title', 'slug'],
      ['updatedAt', undefined],
    ])
    expect(columnLabel(columns[0]!, t, 'de')).toBe('list.col.name')
    expect(recordTitle({ slug: { type: 'slug' } }, { slug: 'offene-stelle' })).toBe('offene-stelle')
    expect(recordTitle({ title: { type: 'number' }, slug: { type: 'slug' } }, { slug: 'offene-stelle' })).toBe('')
  })

  it('stays without a sort in a collection that has no text field at all', () => {
    const [name] = listColumns({ ...people, fields: { age: people.fields.age! } })
    expect(name).toMatchObject({ key: 'title', labelKey: 'list.col.name', sortable: false })
    expect(name!.field).toBeUndefined()
  })
})
