import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { getQuery, readBody } from 'h3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema, Document } from '#kestrel-admin/types/api'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import CollectionEditor from './CollectionEditor.vue'

const { schema } = vi.hoisted(() => {
  const field = (type: string, label: string, rest: Partial<SerializedField> = {}): SerializedField => ({
    type,
    label,
    required: false,
    unique: false,
    localized: true,
    ...rest,
  })
  const fields: Record<string, SerializedField> = {
    title: field('text', 'Title', { required: true }),
    role: field('text', 'Role'),
    tags: field('choice', 'Tags', { options: { multiple: true, choices: [{ value: 'a', label: 'A' }] } }),
  }
  const status = field('choice', 'Status', {
    required: true,
    options: {
      choices: [
        { value: 'draft', label: 'Draft' },
        { value: 'published', label: 'Published' },
      ],
    },
  })
  const staged = { fields: { ...fields, status }, workflow: { field: 'status', live: 'published', draft: 'draft' } }
  const collection = (
    name: string,
    over: Partial<AdminSchema['collections'][number]>,
  ): AdminSchema['collections'][number] => ({
    name,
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
    fields,
    fieldLayout: ['title', 'role', 'tags'].map((name) => ({ kind: 'row' as const, fields: [name], tracks: [1] })),
    capabilities: {
      readAny: { method: 'GET', path: `/admin/${name}/:id` },
      update: { method: 'PATCH', path: `/${name}/:id` },
    },
    ...over,
  })
  const single = (name: string, over: Partial<AdminSchema['collections'][number]>) =>
    collection(name, {
      mode: 'single',
      editorRead: true,
      capabilities: {
        get: { method: 'GET', path: `/${name}` },
        getAny: { method: 'GET', path: `/admin/${name}` },
        set: { method: 'PUT', path: `/${name}` },
      },
      ...over,
    })
  const schema: AdminSchema = {
    locales: { all: ['de', 'en'], primary: 'de', prefixPrimary: false },
    collections: [
      collection('team', { publicFallback: true }),
      collection('locked', {
        publicFallback: true,
        capabilities: { readAny: { method: 'GET', path: '/admin/locked/:id' } },
      }),
      collection('staged', { publicFallback: true, seo: true, ...staged }),
      collection('statusless', { publicFallback: true, statusHidden: true }),
      collection('listed', { publicFallback: ['tags'] }),
      collection('never', {}),
      single('plain', {}),
      single('filled', { publicFallback: true }),
    ],
    features: [],
    capabilities: {},
  }
  return { schema }
})

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

beforeEach(() => {
  window.matchMedia = (media: string) => ({
    matches: false,
    media,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })
})

const unregisterAll: (() => void)[] = []
afterEach(() => unregisterAll.splice(0).forEach((unregister) => unregister()))

type Fields = Record<string, unknown>
const DEFAULT: Fields = { title: 'Messe', role: 'Planung', tags: ['a'], status: 'published' }
const document_ = (fields: Fields, translations: Record<string, boolean> = { de: true, en: true }): Document =>
  boundaryCast<Document>({ id: 'e1', createdAt: 0, updatedAt: 1, _translations: translations, ...fields }, 'json')

async function open(
  collection: string,
  english: Fields,
  { german = DEFAULT, translations }: { german?: Fields; translations?: Record<string, boolean> } = {},
) {
  const multi = !['plain', 'filled'].includes(collection)
  const path = multi ? `/api/admin/${collection}/e1` : `/api/admin/${collection}`
  const sent: Fields[] = []
  const stored = { title: 'Fair', role: null, tags: null, ...english }
  unregisterAll.push(
    registerEndpoint(path, {
      method: 'GET',
      handler: (event) => document_(getQuery(event).locale === 'de' ? german : stored, translations),
    }),
    registerEndpoint(multi ? `/api/${collection}/e1` : `/api/${collection}`, {
      method: multi ? 'PATCH' : 'PUT',
      handler: async (event) => {
        sent.push(boundaryCast<Fields>(await readBody(event), 'json'))
        return document_(stored, translations)
      },
    }),
  )
  const wrapper = await mountSuspended(CollectionEditor, {
    props: { collection, id: multi ? 'e1' : 'single', localeParam: 'en', actions: false },
    attachTo: document.body,
  })
  unregisterAll.push(() => wrapper.unmount())
  await vi.waitFor(() =>
    expect(wrapper.find('[data-field-key="role"] .field-source').exists() || german.role === '').toBe(true),
  )
  const cell = (name: string) => wrapper.get(`[data-field-key="${name}"]`)
  const note = (name: string) => {
    const line = cell(name).find('.field-empty-note .ui-note-line')
    return line.exists() ? line.text() : null
  }
  const button = (name: string) => cell(name).find('.field-empty-note button')
  const save = async () => {
    await wrapper.find('form').trigger('submit')
    await vi.waitFor(() => expect(sent.length).toBe(1))
    return sent[0]!
  }
  return { wrapper, cell, note, button, save, input: () => cell('role').get('input') }
}

const SHOWS_SOURCE = en['translationSource.websiteSource'].replace('{locale}', 'DE')
const SHOWS_NOTHING = en['translationSource.websiteNothing']
const UNPUBLISHED = en['translationSource.websiteUnpublished'].replace('{locale}', 'DE')

describe('an empty field of a translation', () => {
  it('says the website shows the default content while it was never entered', async () => {
    const form = await open('team', {})
    expect(form.note('role')).toBe(SHOWS_SOURCE)
    expect(form.button('role').exists()).toBe(false)
  })

  it('ties the line to its control', async () => {
    const form = await open('team', {})
    for (const [name, control] of [
      ['role', 'input'],
      ['tags', '[role="group"] [aria-describedby]'],
    ] as const) {
      const id = form.cell(name).get('.field-empty-note .ui-note-line').attributes('id')
      expect(id).toBeTruthy()
      const tied = form.cell(name).findAll(`[aria-describedby~="${id}"]`)
      expect(tied.length, `${name} ${control}`).toBeGreaterThan(0)
    }
  })

  it('keeps saying so for a text typed and deleted again', async () => {
    const form = await open('team', {})
    await form.input().setValue('Plans')
    expect(form.note('role')).toBeNull()
    await form.input().setValue('')
    expect(form.note('role')).toBe(SHOWS_SOURCE)
  })

  it('says the website shows nothing once the text is emptied, before and after it is stored', async () => {
    const form = await open('team', { role: 'Planning' })
    expect(form.note('role')).toBeNull()
    await form.input().setValue('')
    expect(form.note('role')).toBe(SHOWS_NOTHING)
    expect((await open('team', { role: '' })).note('role')).toBe(SHOWS_NOTHING)
    expect((await open('team', { tags: [] })).note('tags')).toBe(SHOWS_NOTHING)
  })

  it('sends the field back to the default content from its button, and saves it as never entered', async () => {
    const form = await open('team', { role: '' })
    const button = form.button('role')
    expect(button.text()).toBe(en['translationSource.showSource'].replace('{locale}', 'DE'))
    expect(button.attributes('aria-label')).toBe(
      en['translationSource.showSourceNamed'].replace('{locale}', 'DE').replace('{field}', 'Role'),
    )
    await button.trigger('click')
    expect(form.note('role')).toBe(SHOWS_SOURCE)
    expect(form.button('role').exists()).toBe(false)
    await vi.waitFor(() => expect(document.activeElement).toBe(form.input().element))
    expect(await form.save()).toEqual({ locale: 'en', role: null })
  })

  it('takes a value it was emptied to back to null as well', async () => {
    const form = await open('team', { role: 'Planning' })
    await form.input().setValue('')
    await form.button('role').trigger('click')
    expect(await form.save()).toEqual({ locale: 'en', role: null })
  })

  it('offers no button in a read-only form', async () => {
    const form = await open('locked', { role: '' })
    expect(form.note('role')).toBe(SHOWS_NOTHING)
    expect(form.button('role').exists()).toBe(false)
  })

  it('says nothing of a required field, or where the default language holds nothing', async () => {
    const form = await open('team', { title: '', role: '' }, { german: { ...DEFAULT, role: '', tags: [] } })
    expect(form.note('title')).toBeNull()
    expect(form.note('role')).toBeNull()
    expect(form.note('tags')).toBeNull()
  })

  it('says nothing while the translation is being created', async () => {
    const form = await open('team', { title: null }, { translations: { de: true, en: false } })
    expect(form.note('role')).toBeNull()
  })

  it("says nothing of a field that never takes the default language's content", async () => {
    for (const collection of ['plain', 'never']) {
      for (const stored of [null, '']) {
        const form = await open(collection, { role: stored })
        expect(form.note('role'), collection).toBeNull()
        unregisterAll.splice(0).forEach((unregister) => unregister())
      }
    }
    expect((await open('filled', { role: null })).note('role')).toBe(SHOWS_SOURCE)
  })

  it('says the website shows nothing while the default language is not published', async () => {
    const german = { ...DEFAULT, status: 'draft' }
    expect((await open('staged', { status: 'draft' }, { german })).note('role')).toBe(UNPUBLISHED)
    expect((await open('staged', { status: 'draft' })).note('role')).toBe(SHOWS_SOURCE)
    const emptied = await open('staged', { role: '', status: 'draft' }, { german })
    expect(emptied.note('role')).toBe(SHOWS_NOTHING)
    await emptied.button('role').trigger('click')
    expect(emptied.note('role')).toBe(UNPUBLISHED)
  })

  it('says nothing of a field the data files do not fill', async () => {
    const form = await open('listed', { tags: [] })
    expect(form.note('role')).toBeNull()
    expect(form.note('tags')).toBe(SHOWS_NOTHING)
  })

  it('states nothing where the account does not see the status', async () => {
    const form = await open('statusless', { role: '' })
    expect(form.note('role')).toBeNull()
    expect(form.note('tags')).toBeNull()
  })
})
