import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import { isRoutedCollection } from '#kestrel/pipelines'
import {
  collectionLayoutProblems,
  serializeCollections,
  type CollectionRouting,
  type CollectionUi,
  type ContentType,
} from './serialize'
import { contentTypes } from '../../../playground/shared/model'
import fieldTypes from '../../../playground/shared/field-types'
import { customFieldTypes } from '../field-types'
import playgroundUi from '../../../playground/shared/collections-ui'
import { syntheticContentTypes } from '../pipelines/__fixtures__/synthetic-collections'
import { syntheticCollectionsUi } from './__fixtures__/synthetic-collections-ui'

const describedTypes: Record<string, ContentType> = {
  ...contentTypes,
  pages: {
    ...contentTypes.pages,
    fields: { ...contentTypes.pages.fields, accent: { type: 'text' }, blockAliases: { type: 'json' } },
  },
  blog: {
    ...contentTypes.blog,
    fields: {
      ...contentTypes.blog.fields,
      zone: { type: 'text' },
      doors: { type: 'text' },
      period: { type: 'json' },
      hours: { type: 'json' },
      days: { type: 'json' },
      blockAliases: { type: 'json' },
    },
  },
  settings: { ...contentTypes.settings, fields: { ...contentTypes.settings.fields, mounts: { type: 'json' } } },
}
const playgroundCustomTypes = customFieldTypes(contentTypes, fieldTypes)

function routingFor(
  types: Readonly<Record<string, { kind: 'single' | 'multi'; mount?: boolean }>>,
): Record<string, CollectionRouting> {
  return Object.fromEntries(
    Object.entries(types).map(([name, model]) => [
      name,
      { routed: isRoutedCollection(name, model), published: isRoutedCollection(name, model) },
    ]),
  )
}

describe('serializeCollections labels for collections without a UI entry', () => {
  it('labels the standard collections in both admin languages and leaves others by name', () => {
    const types: Record<string, ContentType> = {
      redirects: { kind: 'single', fields: { rules: { type: 'json' } } },
      settings: { kind: 'single', fields: { title: { type: 'text' } } },
      talks: { kind: 'multi', fields: { title: { type: 'text' } } },
    }
    const byName = Object.fromEntries(serializeCollections(types, {}, {}).map((c) => [c.name, c.label]))
    expect(byName.redirects).toEqual({
      singular: { en: 'Redirects', de: 'Weiterleitungen' },
      plural: { en: 'Redirects', de: 'Weiterleitungen' },
    })
    expect(byName.settings?.plural).toEqual({ en: 'Settings', de: 'Einstellungen' })
    expect(byName.talks).toEqual({ singular: 'talks', plural: 'talks' })
  })
})

describe('serializeCollections of fields written as their type names', () => {
  it('serializes them like the objects that say only the type', () => {
    const written = boundaryCast<Record<string, ContentType>>(
      { talks: { kind: 'multi', fields: { title: 'text', slug: 'slug', body: 'json' } } },
      'host',
    )
    const spelled: Record<string, ContentType> = {
      talks: { kind: 'multi', fields: { title: { type: 'text' }, slug: { type: 'slug' }, body: { type: 'json' } } },
    }

    const ui: Record<string, CollectionUi> = {
      talks: { label: { singular: 'Talk', plural: 'Talks' }, editor: 'blocks' },
    }
    expect(serializeCollections(written, ui, routingFor(written))).toEqual(
      serializeCollections(spelled, ui, routingFor(spelled)),
    )
  })
})

describe('serializeCollections golden fixture', () => {
  it("matches today's frozen playground output", () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const fixture: unknown = JSON.parse(
      readFileSync(fileURLToPath(new URL('./__fixtures__/collections.playground.json', import.meta.url)), 'utf-8'),
    )
    expect(
      serializeCollections(describedTypes, playgroundUi, routingFor(describedTypes), playgroundCustomTypes),
    ).toEqual(fixture)
    expect(warn).not.toHaveBeenCalled()
    warn.mockRestore()
  })

  it("reports the declared field type and keeps the storage type for the admin's fallback", () => {
    const pages = serializeCollections(
      describedTypes,
      playgroundUi,
      routingFor(describedTypes),
      playgroundCustomTypes,
    ).find((collection) => collection.name === 'pages')
    expect(pages?.fields.accent).toMatchObject({ type: 'color', storageType: 'text' })
  })

  it('puts the hint of a field override on the field and not into its options', () => {
    const blog = serializeCollections(
      describedTypes,
      playgroundUi,
      routingFor(describedTypes),
      playgroundCustomTypes,
    ).find((collection) => collection.name === 'blog')
    expect(blog?.fields.title?.hint).toEqual({
      en: 'Shown in the browser tab and in search results.',
      de: 'Erscheint im Browser-Tab und in den Suchergebnissen.',
    })
    expect(blog?.fields.title?.options?.hint).toBeUndefined()
  })

  it('leaves the storage type alone when no custom type is declared for the field', () => {
    const pages = serializeCollections(describedTypes, playgroundUi, routingFor(describedTypes)).find(
      (collection) => collection.name === 'pages',
    )
    expect(pages?.fields.accent).toMatchObject({ type: 'text' })
    expect(pages?.fields.accent?.storageType).toBeUndefined()
  })
})

describe('serializeCollections golden fixture: synthetic collections', () => {
  it('derives rail/system/account placement and status/body flags for news, profile and notifications', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const fixture: unknown = JSON.parse(
      readFileSync(fileURLToPath(new URL('./__fixtures__/collections.synthetic.json', import.meta.url)), 'utf-8'),
    )
    expect(
      serializeCollections(syntheticContentTypes, syntheticCollectionsUi, routingFor(syntheticContentTypes)),
    ).toEqual(fixture)
    expect(warn).not.toHaveBeenCalled()
    warn.mockRestore()
  })

  it('keeps unfilteredPipelines out of the serialized collection', () => {
    const ui = {
      ...syntheticCollectionsUi,
      news: { ...syntheticCollectionsUi.news!, unfilteredPipelines: ['latestNews'] },
    }
    const news = serializeCollections(syntheticContentTypes, ui, routingFor(syntheticContentTypes)).find(
      (collection) => collection.name === 'news',
    )
    expect(news).toBeDefined()
    expect(JSON.stringify(news)).not.toContain('unfilteredPipelines')
    expect(JSON.stringify(news)).not.toContain('latestNews')
  })

  it('defaults placement to rail when the UI entry does not set one', () => {
    const [, , pages, news] = serializeCollections(
      syntheticContentTypes,
      syntheticCollectionsUi,
      routingFor(syntheticContentTypes),
    )
    expect(pages!.placement).toBe('rail')
    expect(news!.placement).toBe('rail')
  })

  it('throws for an invalid placement value', () => {
    const ui: Record<string, CollectionUi> = {
      widgets: { label: { singular: 'w', plural: 'w' }, placement: boundaryCast('nowhere', 'json') },
    }
    expect(() =>
      serializeCollections({ widgets: { kind: 'multi', fields: { title: { type: 'text' } } } }, ui, {}),
    ).toThrow(/placement/)
  })

  it('throws when a multi-kind collection uses placement "system"', () => {
    const ui: Record<string, CollectionUi> = {
      news: { label: { singular: 'n', plural: 'n' }, placement: 'system' },
    }
    expect(() =>
      serializeCollections({ news: { kind: 'multi', fields: { title: { type: 'text' } } } }, ui, {}),
    ).toThrow(/"news".*"multi".*"system"/)
  })

  it('throws when a multi-kind collection uses placement "account"', () => {
    const ui: Record<string, CollectionUi> = {
      news: { label: { singular: 'n', plural: 'n' }, placement: 'account' },
    }
    expect(() =>
      serializeCollections({ news: { kind: 'multi', fields: { title: { type: 'text' } } } }, ui, {}),
    ).toThrow(/"news".*"multi".*"account"/)
  })
})

describe('serializeCollections validation', () => {
  const types = {
    pages: {
      kind: 'multi' as const,
      fields: {
        slug: { type: 'slug', required: true },
        title: { type: 'text', required: true },
        status: { type: 'enum', options: ['draft', 'finished', 'published'] },
        author: { type: 'ref', to: 'authors' },
      },
    },
    authors: {
      kind: 'multi' as const,
      fields: {
        name: { type: 'text' },
      },
    },
  }

  it('throws when a UI entry names a collection missing from the model', () => {
    const ui: Record<string, CollectionUi> = { ghost: { label: { singular: 'g', plural: 'g' } } }
    expect(() => serializeCollections(types, ui, {})).toThrow(/"ghost"/)
  })

  it('throws when fieldLayout names a field the model lacks', () => {
    const ui: Record<string, CollectionUi> = {
      pages: { label: { singular: 'p', plural: 'p' }, fieldLayout: [{ kind: 'row', fields: ['nope'], tracks: [1] }] },
    }
    expect(() => serializeCollections(types, ui, {})).toThrow(/nope/)
  })

  it('throws when fieldLabels names a field the model lacks', () => {
    const ui: Record<string, CollectionUi> = {
      pages: { label: { singular: 'p', plural: 'p' }, fieldLabels: { nope: 'x' } },
    }
    expect(() => serializeCollections(types, ui, {})).toThrow(/nope/)
  })

  it('throws when fieldOverrides names a field the model lacks', () => {
    const ui: Record<string, CollectionUi> = {
      pages: { label: { singular: 'p', plural: 'p' }, fieldOverrides: { nope: { required: true } } },
    }
    expect(() => serializeCollections(types, ui, {})).toThrow(/nope/)
  })

  it('carries richtext options from fieldOverrides into the serialized field', () => {
    const richTypes: Record<string, ContentType> = {
      talks: { kind: 'multi', fields: { title: { type: 'text' }, description: { type: 'richtext' } } },
    }
    const ui: Record<string, CollectionUi> = {
      talks: {
        label: { singular: 't', plural: 't' },
        fieldOverrides: { description: { options: { headings: [2, 3], formats: ['bold', 'link'] } } },
      },
    }
    const talks = serializeCollections(richTypes, ui, { talks: { routed: false, published: false } }).find(
      (collection) => collection.name === 'talks',
    )
    expect(talks?.fields.description).toMatchObject({
      type: 'richtext',
      options: { headings: [2, 3], formats: ['bold', 'link'] },
    })
  })

  it('throws for the removed precision time of a date field override and names the field', () => {
    const dated: Record<string, ContentType> = {
      events: { kind: 'multi', fields: { title: { type: 'text' }, opens: { type: 'date' } } },
    }
    const ui: Record<string, CollectionUi> = {
      events: { label: { singular: 'e', plural: 'e' }, fieldOverrides: { opens: { options: { precision: 'time' } } } },
    }
    expect(() => serializeCollections(dated, ui, { events: { routed: false, published: false } })).toThrow(
      'collections: "events" field "opens": the precision "time" of a date field was removed',
    )
  })

  it('serializes a time zone field as a timeZone field stored as text and keeps the zone field option of a date', () => {
    const dated: Record<string, ContentType> = {
      events: {
        kind: 'multi',
        fields: { title: { type: 'text' }, starts: { type: 'date' }, zone: { type: 'text', required: true } },
      },
    }
    const ui: Record<string, CollectionUi> = {
      events: { label: { singular: 'e', plural: 'e' }, fieldOverrides: { starts: { options: { zoneField: 'zone' } } } },
    }
    const events = serializeCollections(
      dated,
      ui,
      { events: { routed: false, published: false } },
      { events: { zone: 'timeZone' } },
    ).find((collection) => collection.name === 'events')
    expect(events?.fields.zone).toMatchObject({ type: 'timeZone', storageType: 'text', required: true })
    expect(events?.fields.starts).toMatchObject({
      type: 'datetime',
      options: { precision: 'datetime', zoneField: 'zone' },
    })
  })

  it('throws when a richtext override names an unknown format or heading level', () => {
    const richTypes: Record<string, ContentType> = {
      talks: { kind: 'multi', fields: { title: { type: 'text' }, description: { type: 'richtext' } } },
    }
    const routing = { talks: { routed: false, published: false } }
    const serialize = (options: Record<string, unknown>) =>
      serializeCollections(
        richTypes,
        { talks: { label: { singular: 't', plural: 't' }, fieldOverrides: { description: { options } } } },
        routing,
      )
    expect(() => serialize({ formats: ['Bold'] })).toThrow(/collections: "talks" field "description" richtext .*"Bold"/)
    expect(() => serialize({ headings: [0] })).toThrow(/"headings" names 0/)
  })

  it('serializes a media reference as an image field unless fieldOverrides names the media types it accepts', () => {
    const mediaTypes: Record<string, ContentType> = {
      talks: {
        kind: 'multi',
        fields: {
          title: { type: 'text' },
          poster: { type: 'ref', to: 'media' },
          recording: { type: 'ref', to: 'media' },
        },
      },
    }
    const ui: Record<string, CollectionUi> = {
      talks: {
        label: { singular: 't', plural: 't' },
        fieldOverrides: { recording: { options: { accept: ['video/mp4', 'video/webm'] } } },
      },
    }
    const talks = serializeCollections(mediaTypes, ui, { talks: { routed: false, published: false } }).find(
      (collection) => collection.name === 'talks',
    )
    expect(talks?.fields.poster).toMatchObject({ type: 'media', options: { accept: 'image' } })
    expect(talks?.fields.recording).toMatchObject({ type: 'media', options: { accept: ['video/mp4', 'video/webm'] } })
  })

  it('carries a single-string accept of a media override as written, which the picker takes as any', () => {
    const mediaTypes: Record<string, ContentType> = {
      talks: { kind: 'multi', fields: { title: { type: 'text' }, recording: { type: 'ref', to: 'media' } } },
    }
    const ui: Record<string, CollectionUi> = {
      talks: { label: { singular: 't', plural: 't' }, fieldOverrides: { recording: { options: { accept: 'video' } } } },
    }
    const talks = serializeCollections(mediaTypes, ui, { talks: { routed: false, published: false } }).find(
      (collection) => collection.name === 'talks',
    )
    expect(talks?.fields.recording).toMatchObject({ type: 'media', options: { accept: 'video' } })
  })

  it('leaves a richtext field without overrides without options', () => {
    const richTypes: Record<string, ContentType> = {
      talks: { kind: 'multi', fields: { title: { type: 'text' }, description: { type: 'richtext' } } },
    }
    const ui: Record<string, CollectionUi> = { talks: { label: { singular: 't', plural: 't' } } }
    const talks = serializeCollections(richTypes, ui, { talks: { routed: false, published: false } }).find(
      (collection) => collection.name === 'talks',
    )
    expect(talks?.fields.description).not.toHaveProperty('options')
  })

  it('throws when editorOwned names a field the model lacks', () => {
    const ui: Record<string, CollectionUi> = {
      pages: { label: { singular: 'p', plural: 'p' }, editorOwned: ['nope'] },
    }
    expect(() => serializeCollections(types, ui, {})).toThrow(/nope/)
  })

  it('throws when slug.options.from names a missing field', () => {
    const ui: Record<string, CollectionUi> = {
      pages: { label: { singular: 'p', plural: 'p' }, fieldOverrides: { slug: { options: { from: 'nope' } } } },
    }
    expect(() => serializeCollections(types, ui, {})).toThrow(/nope/)
  })

  it('throws when a model enum value has no matching fieldOverrides choice', () => {
    const ui: Record<string, CollectionUi> = {
      pages: {
        label: { singular: 'p', plural: 'p' },
        fieldOverrides: {
          status: {
            options: {
              choices: [
                { value: 'draft', label: 'Draft' },
                { value: 'finished', label: 'Finished' },
              ],
            },
          },
        },
      },
    }
    expect(() => serializeCollections(types, ui, {})).toThrow(/published/)
  })

  it("throws when a fieldOverrides choices.value is not in the model's enum.options", () => {
    const ui: Record<string, CollectionUi> = {
      pages: {
        label: { singular: 'p', plural: 'p' },
        fieldOverrides: {
          status: {
            options: {
              choices: [
                { value: 'draft', label: 'Draft' },
                { value: 'published', label: 'Published' },
                { value: 'archived', label: 'Archived' },
              ],
            },
          },
        },
      },
    }
    expect(() => serializeCollections(types, ui, {})).toThrow(/archived/)
  })

  it('throws when a relation labelField is missing on the target type', () => {
    const badTypes = {
      ...types,
      authors: { kind: 'multi' as const, fields: { count: { type: 'number' } } },
    }
    const ui: Record<string, CollectionUi> = { pages: { label: { singular: 'p', plural: 'p' } } }
    expect(() => serializeCollections(badTypes, ui, {})).toThrow(/author/)
  })

  it('resolves a relation labelField to the first text field on the target type when no override is given', () => {
    const ui: Record<string, CollectionUi> = { pages: { label: { singular: 'p', plural: 'p' } } }
    const [pages] = serializeCollections(types, ui, {})
    expect(pages!.fields.author!.relation).toEqual({ collection: 'authors', many: false, labelField: 'name' })
  })

  it('deep-merges fieldOverrides.relation so a partial override keeps collection and many', () => {
    const withNick = {
      ...types,
      authors: { kind: 'multi' as const, fields: { ...types.authors.fields, nick: { type: 'text' } } },
    }
    const ui: Record<string, CollectionUi> = {
      pages: {
        label: { singular: 'p', plural: 'p' },
        fieldOverrides: { author: { relation: { labelField: 'nick' } } },
      },
    }
    const [pages] = serializeCollections(withNick, ui, {})
    expect(pages!.fields.author!.relation).toEqual({ collection: 'authors', many: false, labelField: 'nick' })
  })

  it("validates fields inside a fieldLayout group's nested rows", () => {
    const ui: Record<string, CollectionUi> = {
      pages: {
        label: { singular: 'p', plural: 'p' },
        fieldLayout: [{ kind: 'group', label: 'g', rows: [{ kind: 'row', fields: ['nope'], tracks: [1] }] }],
      },
    }
    expect(() => serializeCollections(types, ui, {})).toThrow(/nope/)
  })

  it("accepts fields inside a fieldLayout group's nested rows", () => {
    const ui: Record<string, CollectionUi> = {
      pages: {
        label: { singular: 'p', plural: 'p' },
        fieldLayout: [{ kind: 'group', label: 'g', rows: [{ kind: 'row', fields: ['title'], tracks: [1] }] }],
      },
    }
    expect(() => serializeCollections(types, ui, {})).not.toThrow()
  })

  it('validates options.from for any field of type slug, not only one literally named "slug"', () => {
    const slugTypes = {
      widgets: {
        kind: 'multi' as const,
        fields: {
          path: { type: 'slug', required: true },
          title: { type: 'text', required: true },
        },
      },
    }
    const ui: Record<string, CollectionUi> = {
      widgets: { label: { singular: 'w', plural: 'w' }, fieldOverrides: { path: { options: { from: 'nope' } } } },
    }
    expect(() => serializeCollections(slugTypes, ui, {})).toThrow(/nope/)
  })

  const typesWithSeo = {
    ...types,
    pages: {
      kind: 'multi' as const,
      fields: { ...types.pages.fields, seo: { type: 'json' }, shareImage: { type: 'ref', to: 'media' } },
    },
  }

  it('throws when seoFields names a field the model lacks', () => {
    const ui: Record<string, CollectionUi> = {
      pages: { label: { singular: 'p', plural: 'p' }, seoFields: ['nope'] },
    }
    expect(() => serializeCollections(typesWithSeo, ui, {})).toThrow(/nope/)
  })

  it('throws when seoFields is used but the collection has no seo field', () => {
    const ui: Record<string, CollectionUi> = {
      pages: { label: { singular: 'p', plural: 'p' }, seoFields: ['author'] },
    }
    expect(() => serializeCollections(types, ui, {})).toThrow(/seo/)
  })

  it('throws when a field is listed in both fieldLayout and seoFields', () => {
    const ui: Record<string, CollectionUi> = {
      pages: {
        label: { singular: 'p', plural: 'p' },
        fieldLayout: [{ kind: 'row', fields: ['shareImage'], tracks: [1] }],
        seoFields: ['shareImage'],
      },
    }
    expect(() => serializeCollections(typesWithSeo, ui, {})).toThrow(/shareImage/)
  })

  it('excludes seoFields from the auto-generated fieldLayout', () => {
    const ui: Record<string, CollectionUi> = {
      pages: { label: { singular: 'p', plural: 'p' }, seoFields: ['shareImage'] },
    }
    const [pages] = serializeCollections(typesWithSeo, ui, {})
    expect(pages!.fieldLayout?.some((n) => n.kind === 'row' && n.fields.includes('shareImage'))).toBe(false)
    expect(pages!.seoFields).toEqual(['shareImage'])
  })

  it('deep-merges fieldOverrides.options so a partial override keeps generated keys', () => {
    const ui: Record<string, CollectionUi> = {
      pages: { label: { singular: 'p', plural: 'p' }, fieldOverrides: { status: { options: { display: 'buttons' } } } },
    }
    const [pages] = serializeCollections(types, ui, {})
    expect(pages!.fields.status!.options).toEqual({
      choices: [
        { value: 'draft', label: 'draft' },
        { value: 'finished', label: 'finished' },
        { value: 'published', label: 'published' },
      ],
      display: 'buttons',
    })
  })

  const typesWithLayout = {
    ...types,
    pages: { kind: 'multi' as const, fields: { ...types.pages.fields, layout: { type: 'text' } } },
  }

  it('exposes layoutField true only when the model has a layout field', () => {
    const ui: Record<string, CollectionUi> = {
      pages: { label: { singular: 'p', plural: 'p' } },
      authors: { label: { singular: 'a', plural: 'a' } },
    }
    const [pages, authors] = serializeCollections(typesWithLayout, ui, {})
    expect(pages!.layoutField).toBe(true)
    expect(authors!.layoutField).toBe(false)
  })

  it('exposes layoutField false when the model has layout but no slug', () => {
    const noSlugTypes = {
      authors: { kind: 'multi' as const, fields: { ...types.authors.fields, layout: { type: 'text' } } },
    }
    const ui: Record<string, CollectionUi> = { authors: { label: { singular: 'a', plural: 'a' } } }
    const [authors] = serializeCollections(noSlugTypes, ui, {})
    expect(authors!.layoutField).toBe(false)
  })

  it('throws when layout is not type "text"', () => {
    const badTypes = {
      ...typesWithLayout,
      pages: { ...typesWithLayout.pages, fields: { ...typesWithLayout.pages.fields, layout: { type: 'number' } } },
    }
    const ui: Record<string, CollectionUi> = { pages: { label: { singular: 'p', plural: 'p' } } }
    expect(() => serializeCollections(badTypes, ui, {})).toThrow(/layout/)
  })

  it('throws when layout is localized', () => {
    const badTypes = {
      ...typesWithLayout,
      pages: {
        ...typesWithLayout.pages,
        fields: { ...typesWithLayout.pages.fields, layout: { type: 'text', localized: true } },
      },
    }
    const ui: Record<string, CollectionUi> = { pages: { label: { singular: 'p', plural: 'p' } } }
    expect(() => serializeCollections(badTypes, ui, {})).toThrow(/layout/)
  })

  it('excludes layout from the auto-generated fieldLayout', () => {
    const ui: Record<string, CollectionUi> = { pages: { label: { singular: 'p', plural: 'p' } } }
    const [pages] = serializeCollections(typesWithLayout, ui, {})
    expect(pages!.fieldLayout?.some((n) => n.kind === 'row' && n.fields.includes('layout'))).toBe(false)
  })

  it('throws when layout is named in an explicit fieldLayout', () => {
    const ui: Record<string, CollectionUi> = {
      pages: { label: { singular: 'p', plural: 'p' }, fieldLayout: [{ kind: 'row', fields: ['layout'], tracks: [1] }] },
    }
    expect(() => serializeCollections(typesWithLayout, ui, {})).toThrow(/layout/)
  })

  it('throws when layout is named in seoFields', () => {
    const ui: Record<string, CollectionUi> = {
      pages: { label: { singular: 'p', plural: 'p' }, seoFields: ['layout'] },
    }
    expect(() =>
      serializeCollections(
        {
          ...typesWithLayout,
          pages: { ...typesWithLayout.pages, fields: { ...typesWithLayout.pages.fields, seo: { type: 'json' } } },
        },
        ui,
        {},
      ),
    ).toThrow(/layout/)
  })

  const typesWithLink = {
    ...types,
    pages: { kind: 'multi' as const, fields: { ...types.pages.fields, link: { type: 'json' } } },
  }

  it('passes an arbitrary link field option like theme through fieldOverrides.options untouched', () => {
    const ui: Record<string, CollectionUi> = {
      pages: {
        label: { singular: 'p', plural: 'p' },
        fieldOverrides: { link: { type: 'link', options: { types: ['internal', 'external'], theme: 'compact' } } },
      },
    }
    const [pages] = serializeCollections(typesWithLink, ui, {})
    expect(pages!.fields.link!.type).toBe('link')
    expect(pages!.fields.link!.options).toEqual({ types: ['internal', 'external'], theme: 'compact' })
  })
})

describe('reserved field names', () => {
  const uiFor = (collection: string): Record<string, CollectionUi> => ({
    [collection]: { label: { singular: collection, plural: collection } },
  })

  const routed = (collection: string): Record<string, CollectionRouting> => ({
    [collection]: { routed: true, published: false },
  })
  const published = (collection: string): Record<string, CollectionRouting> => ({
    [collection]: { routed: false, published: true },
  })

  it('throws when a published (but not routed) type is missing "title"', () => {
    const badTypes = {
      articles: {
        kind: 'multi' as const,
        fields: {
          slug: { type: 'slug', required: true },
          status: { type: 'enum', options: ['draft', 'finished', 'published'] },
        },
      },
    }
    expect(() => serializeCollections(badTypes, uiFor('articles'), published('articles'))).toThrow(/title/)
  })

  it('throws when a routed type is missing "title"', () => {
    const badTypes = {
      pages: {
        kind: 'multi' as const,
        fields: {
          slug: { type: 'slug', required: true },
          status: { type: 'enum', options: ['draft', 'finished', 'published'] },
        },
      },
    }
    expect(() => serializeCollections(badTypes, uiFor('pages'), routed('pages'))).toThrow(/title/)
  })

  it('throws when a routed type is missing "status"', () => {
    const badTypes = {
      pages: {
        kind: 'multi' as const,
        fields: {
          slug: { type: 'slug', required: true },
          title: { type: 'text', required: true },
        },
      },
    }
    expect(() => serializeCollections(badTypes, uiFor('pages'), routed('pages'))).toThrow(/status/)
  })

  it('does not require title or status for a collection with a slug field that is neither routed nor published', () => {
    const types = {
      articles: {
        kind: 'multi' as const,
        fields: {
          slug: { type: 'slug', required: true },
        },
      },
    }
    expect(() => serializeCollections(types, uiFor('articles'), {})).not.toThrow()
  })

  it('throws when status has a value outside the reserved set', () => {
    const badTypes = {
      pages: {
        kind: 'multi' as const,
        fields: {
          slug: { type: 'slug', required: true },
          title: { type: 'text', required: true },
          status: { type: 'enum', options: ['draft', 'finished', 'published', 'archived'] },
        },
      },
    }
    expect(() => serializeCollections(badTypes, uiFor('pages'), {})).toThrow(/archived/)
  })

  it('throws when status is missing one of the three reserved values', () => {
    const badTypes = {
      pages: {
        kind: 'multi' as const,
        fields: {
          slug: { type: 'slug', required: true },
          title: { type: 'text', required: true },
          status: { type: 'enum', options: ['draft', 'published'] },
        },
      },
    }
    expect(() => serializeCollections(badTypes, uiFor('pages'), {})).toThrow(/finished/)
  })

  it('throws when status uses renamed values instead of the reserved ones', () => {
    const badTypes = {
      pages: {
        kind: 'multi' as const,
        fields: {
          slug: { type: 'slug', required: true },
          title: { type: 'text', required: true },
          status: { type: 'enum', options: ['entwurf', 'live'] },
        },
      },
    }
    expect(() => serializeCollections(badTypes, uiFor('pages'), {})).toThrow(/entwurf/)
  })

  it('accepts renamed status values when the collection declares a workflow for them', () => {
    const types = {
      pages: {
        kind: 'multi' as const,
        fields: {
          slug: { type: 'slug', required: true },
          title: { type: 'text', required: true },
          status: { type: 'enum', options: ['entwurf', 'live'] },
        },
      },
    }
    const ui: Record<string, CollectionUi> = {
      pages: {
        label: { singular: 'Page', plural: 'Pages' },
        workflow: { field: 'status', live: 'live', draft: 'entwurf' },
      },
    }
    const pages = serializeCollections(types, ui, {})[0]
    expect(pages?.workflow).toEqual({ field: 'status', live: 'live', draft: 'entwurf' })
    expect(pages?.status).toBe(true)
    expect(pages?.fields.status?.options?.choices).toEqual([
      { value: 'entwurf', label: 'entwurf' },
      { value: 'live', label: 'live' },
    ])
  })

  it('still checks a declared workflow against the model', () => {
    const types = {
      pages: {
        kind: 'multi' as const,
        fields: {
          slug: { type: 'slug', required: true },
          title: { type: 'text', required: true },
          status: { type: 'enum', options: ['entwurf', 'live'] },
        },
      },
    }
    const ui: Record<string, CollectionUi> = {
      pages: {
        label: { singular: 'Page', plural: 'Pages' },
        workflow: { field: 'status', live: 'public', draft: 'entwurf' },
      },
    }
    expect(() => serializeCollections(types, ui, {})).toThrow(/"pages".*"public".*"status"/)
  })

  it('throws when "status" is not type enum', () => {
    const badTypes = {
      pages: {
        kind: 'multi' as const,
        fields: {
          slug: { type: 'slug', required: true },
          title: { type: 'text', required: true },
          status: { type: 'text' },
        },
      },
    }
    expect(() => serializeCollections(badTypes, uiFor('pages'), {})).toThrow(/status/)
  })

  it('throws when "title" is not type text', () => {
    const badTypes = {
      pages: {
        kind: 'multi' as const,
        fields: {
          slug: { type: 'slug', required: true },
          title: { type: 'number' },
          status: { type: 'enum', options: ['draft', 'finished', 'published'] },
        },
      },
    }
    expect(() => serializeCollections(badTypes, uiFor('pages'), {})).toThrow(/title/)
  })

  it('throws when "slug" is not type slug', () => {
    const badTypes = {
      pages: {
        kind: 'multi' as const,
        fields: {
          slug: { type: 'text', required: true },
          title: { type: 'text' },
          status: { type: 'enum', options: ['draft', 'finished', 'published'] },
        },
      },
    }
    expect(() => serializeCollections(badTypes, uiFor('pages'), {})).toThrow(/slug/)
  })

  it('throws when "body" is not type json', () => {
    const badTypes = {
      authors: {
        kind: 'multi' as const,
        fields: {
          name: { type: 'text' },
          body: { type: 'text' },
        },
      },
    }
    expect(() => serializeCollections(badTypes, uiFor('authors'), {})).toThrow(/body/)
  })

  it('throws when "seo" is not type json', () => {
    const badTypes = {
      authors: {
        kind: 'multi' as const,
        fields: {
          name: { type: 'text' },
          seo: { type: 'text' },
        },
      },
    }
    expect(() => serializeCollections(badTypes, uiFor('authors'), {})).toThrow(/seo/)
  })

  it('accepts a minimal non-page-like collection with none of the reserved fields', () => {
    const minimalTypes = {
      authors: {
        kind: 'multi' as const,
        fields: {
          name: { type: 'text' },
        },
      },
    }
    expect(() => serializeCollections(minimalTypes, uiFor('authors'), {})).not.toThrow()
  })
})

describe('fieldLayout completeness', () => {
  const row = (...fields: string[]) => ({ kind: 'row' as const, fields, tracks: fields.map(() => 1) })
  let warn: MockInstance<typeof console.warn>

  beforeEach(() => {
    warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  })
  afterEach(() => {
    warn.mockRestore()
  })

  const typesOf = (name: string, fields: Record<string, ContentType['fields'][string]>) => ({
    [name]: { kind: 'multi' as const, fields },
  })
  const uiOf = (name: string, ui: Partial<CollectionUi>) => ({
    [name]: { label: { singular: name, plural: name }, ...ui },
  })
  const problems = (name: string, fields: Record<string, ContentType['fields'][string]>, ui: Partial<CollectionUi>) =>
    collectionLayoutProblems(typesOf(name, fields), uiOf(name, ui))

  it('reports a field the layout leaves out, with the collection and the field', () => {
    const found = problems(
      'layout_gap',
      { title: { type: 'text' }, subtitle: { type: 'text', required: true } },
      { fieldLayout: [row('title')] },
    )
    expect(found).toHaveLength(1)
    expect(found[0]).toContain('"layout_gap" fieldLayout does not name "subtitle"')
    expect(found[0]).toContain('list it in editorOwned')
  })

  it('serializes the schema of such a collection without throwing or warning', () => {
    const fields = { title: { type: 'text' }, subtitle: { type: 'text', required: true } }
    const result = serializeCollections(
      typesOf('layout_gap', fields),
      uiOf('layout_gap', { fieldLayout: [row('title')] }),
      {},
    )
    expect(result[0]?.fieldLayout).toEqual([row('title')])
    expect(warn).not.toHaveBeenCalled()
  })

  it('reports nothing for editor-owned fields, the derived blockAliases, seo fields, the layout field or a complete layout', () => {
    expect(
      problems(
        'layout_exempt',
        {
          title: { type: 'text' },
          body: { type: 'json' },
          seo: { type: 'json' },
          shareImage: { type: 'text' },
          layout: { type: 'text' },
          blockAliases: { type: 'json' },
        },
        { editor: 'blocks', fieldLayout: [row('title')], editorOwned: ['body', 'seo'], seoFields: ['shareImage'] },
      ),
    ).toEqual([])
    expect(
      problems(
        'layout_complete',
        { title: { type: 'text' }, slug: { type: 'slug' } },
        { fieldLayout: [row('title'), row('slug')] },
      ),
    ).toEqual([])
  })

  it('reports nothing for the mounts field the preset adds to settings, but does for another unnamed one', () => {
    expect(
      problems('settings', { title: { type: 'text' }, mounts: { type: 'json' } }, { fieldLayout: [row('title')] }),
    ).toEqual([])
    const found = problems(
      'not_settings',
      { title: { type: 'text' }, mounts: { type: 'json' } },
      { fieldLayout: [row('title')] },
    )
    expect(found).toHaveLength(1)
    expect(found[0]).toContain('"mounts"')
  })

  it('reports nothing when the layout leaves out the workflow field, which the toolbar sets', () => {
    const status = { type: 'enum', options: ['draft', 'finished', 'published'] }
    expect(
      problems(
        'layout_status',
        { title: { type: 'text' }, slug: { type: 'slug' }, status },
        { fieldLayout: [row('title'), row('slug')] },
      ),
    ).toEqual([])
    const stage = { type: 'enum', options: ['off', 'on'] }
    expect(
      problems(
        'layout_stage',
        { title: { type: 'text' }, stage },
        { fieldLayout: [row('title')], workflow: { field: 'stage', live: 'on', draft: 'off' } },
      ),
    ).toEqual([])
  })

  it('reports a field named twice, with the collection and the field', () => {
    const found = problems(
      'layout_twice',
      { title: { type: 'text' }, slug: { type: 'slug' } },
      { fieldLayout: [row('title', 'slug'), row('slug')] },
    )
    expect(found).toHaveLength(1)
    expect(found[0]).toContain('"layout_twice" fieldLayout names "slug" more than once')
  })

  it('reports nothing for a collection without a fieldLayout', () => {
    expect(problems('layout_none', { title: { type: 'text' }, subtitle: { type: 'text' } }, {})).toEqual([])
  })

  it('still throws for a layout that names an unknown field', () => {
    expect(() =>
      serializeCollections(
        typesOf('layout_unknown', { title: { type: 'text' } }),
        uiOf('layout_unknown', { fieldLayout: [row('nope')] }),
        {},
      ),
    ).toThrow(/unknown field "nope"/)
  })

  it('reports a repeater that comes from fieldOverrides and whose layout leaves out a sub-field', () => {
    const ui: Partial<CollectionUi> = {
      fieldOverrides: {
        rules: {
          type: 'repeater',
          options: { fields: { from: { type: 'text' }, to: { type: 'text' } }, fieldLayout: [row('from')] },
        },
      },
    }
    const found = problems('layout_repeater', { title: { type: 'text' }, rules: { type: 'json' } }, ui)
    expect(found).toHaveLength(1)
    expect(found[0]).toContain('"layout_repeater"')
    expect(found[0]).toContain('repeater "rules"')
    expect(found[0]).toContain('"to"')
  })

  it('reports nothing for a complete repeater layout, nested ones included', () => {
    const inner = { type: 'repeater', options: { fields: { a: { type: 'text' } }, fieldLayout: [row('a')] } }
    const ui: Partial<CollectionUi> = {
      fieldOverrides: {
        rules: {
          type: 'repeater',
          options: { fields: { from: { type: 'text' }, children: inner }, fieldLayout: [row('from'), row('children')] },
        },
      },
    }
    expect(problems('layout_repeater_ok', { title: { type: 'text' }, rules: { type: 'json' } }, ui)).toEqual([])
  })

  it("reports nothing for the playground's collections", () => {
    expect(collectionLayoutProblems(describedTypes, playgroundUi)).toEqual([])
  })
})
