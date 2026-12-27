import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { readBody } from 'h3'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { computed } from 'vue'
import type { AdminSchema, Document, PathPreview } from '#kestrel-admin/types/api'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { boundaryCast } from '#kestrel/cast'
import type { EditorExpose } from '../utils/editor-expose'
import { en } from '../i18n/en'
import { interpolate } from '#kestrel-admin/composables/useT'
import CollectionEditor from './CollectionEditor.vue'

const { schema } = vi.hoisted(() => {
  const titleField: SerializedField = { type: 'text', required: true, unique: false, label: 'Title' }
  const slugField = (required: boolean): SerializedField => ({
    type: 'slug',
    required,
    unique: false,
    label: 'Address',
  })
  const statusField: SerializedField = {
    type: 'choice',
    required: false,
    unique: false,
    label: 'Status',
    options: {
      choices: [
        { value: 'draft', label: 'draft' },
        { value: 'published', label: 'published' },
      ],
    },
  }
  const collection = (
    name: string,
    required: boolean,
    startPage?: { field: string; slug: string },
  ): AdminSchema['collections'][number] => ({
    name,
    mode: 'multi',
    translatable: false,
    routed: true,
    published: false,
    hasSlug: true,
    seo: false,
    status: true,
    layoutField: false,
    blocks: { enabled: false },
    editor: 'fields',
    nav: true,
    placement: 'rail',
    fields: {
      title: titleField,
      slug: slugField(required),
      status: statusField,
      ...(name === 'pages'
        ? { parent: { type: 'text', required: false, unique: false, label: 'Parent' } satisfies SerializedField }
        : {}),
    },
    workflow: { field: 'status', live: 'published', draft: 'draft' },
    fieldLayout: [
      { kind: 'row', fields: ['title'], tracks: [1] },
      { kind: 'row', fields: ['slug'], tracks: [1] },
      ...(name === 'pages' ? [{ kind: 'row' as const, fields: ['parent'], tracks: [1] }] : []),
    ],
    capabilities: {
      readAny: { method: 'GET', path: `/admin/${name}/:id` },
      update: { method: 'PATCH', path: `/${name}/:id` },
      create: { method: 'POST', path: `/${name}` },
      previewPath: { method: 'POST', path: `/admin/${name}/path-preview` },
    },
    ...(startPage ? { startPage } : {}),
  })
  const schema: AdminSchema = {
    locales: { all: ['en'], primary: 'en', prefixPrimary: false },
    collections: [
      collection('pages', false, { field: 'slug', slug: 'start' }),
      collection('posts', true),
      collection('notes', false),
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
  refresh: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

const unregisterAll: (() => void)[] = []
afterEach(() => {
  unregisterAll.splice(0).forEach((unregister) => unregister())
})

const TAKEN: PathPreview = {
  path: '/',
  reachable: false,
  reason: 'taken',
  conflict: { path: '/', locale: 'en', type: 'pages', id: 'p9', label: 'Welcome' },
  shadows: [],
  exposesParentSlug: null,
}
const FREE: PathPreview = {
  path: '/',
  reachable: true,
  reason: null,
  conflict: null,
  shadows: [],
  exposesParentSlug: null,
}

async function mount(collection: string, address: string | null, preview: PathPreview = FREE, parent?: string) {
  const writes: unknown[] = []
  const previews: unknown[] = []
  const record: Document = {
    id: 'p1',
    title: 'Old title',
    slug: address,
    status: 'draft',
    ...(parent === undefined ? {} : { parent }),
    createdAt: 0,
    updatedAt: 1,
  }
  unregisterAll.push(registerEndpoint(`/api/admin/${collection}/p1`, { method: 'GET', handler: () => record }))
  unregisterAll.push(
    registerEndpoint(`/api/admin/${collection}/path-preview`, {
      method: 'POST',
      handler: (event) =>
        readBody(event).then((body: unknown) => {
          previews.push(body)
          return preview
        }),
    }),
  )
  unregisterAll.push(
    registerEndpoint(`/api/${collection}/p1`, {
      method: 'PATCH',
      handler: (event) =>
        readBody(event).then((body: Record<string, unknown>) => {
          writes.push(body)
          return { ...record, ...body, updatedAt: 2 }
        }),
    }),
  )
  const wrapper = await mountSuspended(CollectionEditor, { props: { collection, id: 'p1' }, attachTo: document.body })
  onTestFinished(() => wrapper.unmount())
  const title = () => wrapper.get('input[type=text]')
  await vi.waitFor(() => expect(title().element).toHaveProperty('value', 'Old title'))
  const slug = () => wrapper.findAll('input[type=text]')[1]!
  const save = async () => {
    await title().setValue('New title')
    await wrapper.get('form').trigger('submit')
  }
  return { wrapper, writes, previews, slug, save }
}

describe('an empty address', () => {
  it('saves the start page slug of a collection that has a start page', async () => {
    const { writes, slug, save } = await mount('pages', 'about')
    await slug().setValue('')
    await save()
    await vi.waitFor(() => expect(writes).toEqual([expect.objectContaining({ slug: 'start' })]))
  })

  it('asks for the start page path and says before saving that it is taken', async () => {
    const { wrapper, writes, previews, slug } = await mount('pages', 'about', TAKEN)
    await slug().setValue('')
    await vi.waitFor(() => expect(previews).toContainEqual(expect.objectContaining({ slug: 'start' })))
    await vi.waitFor(() =>
      expect(wrapper.find('.ui-field__error').text()).toContain(
        interpolate(en['field.slug.homeTaken'], { path: '/', locale: 'EN', label: 'Welcome' }),
      ),
    )
    expect(writes).toEqual([])
  })

  it('is not reproached on a new page before the address was touched or a save was tried', async () => {
    const previews: unknown[] = []
    unregisterAll.push(
      registerEndpoint('/api/admin/pages/path-preview', {
        method: 'POST',
        handler: (event) =>
          readBody(event).then((body: unknown) => {
            previews.push(body)
            return TAKEN
          }),
      }),
    )
    const wrapper = await mountSuspended(CollectionEditor, {
      props: { collection: 'pages', id: 'new' },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(previews).toContainEqual(expect.objectContaining({ slug: 'start' })))
    await wrapper.get('input[type=text]').setValue('A title')
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(wrapper.find('.ui-field__error').exists()).toBe(false)
    const address = wrapper.findAll('input[type=text]')[1]!
    await address.setValue('x')
    await address.setValue('')
    await vi.waitFor(() => expect(wrapper.find('.ui-field__error').exists()).toBe(true))
  })

  it('is reproached on a new page once a save was tried', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/pages/path-preview', { method: 'POST', handler: () => TAKEN }))
    const wrapper = await mountSuspended(CollectionEditor, {
      props: { collection: 'pages', id: 'new' },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    await wrapper.get('form').trigger('submit')
    await vi.waitFor(() =>
      expect(
        wrapper
          .findAll('.ui-field__error')
          .map((error) => error.text())
          .join(),
      ).toContain(interpolate(en['field.slug.homeTaken'], { path: '/', locale: 'EN', label: 'Welcome' })),
    )
  })

  it('of a stored entry is not a change of the person, and is sent before the entry goes live', async () => {
    const { wrapper, writes } = await mount('pages', null)
    const editor = () => boundaryCast<EditorExpose>(wrapper.vm, 'json')
    expect(editor().dirty).toBe(false)
    expect(editor().canSave).toBe(true)
    await editor().setStatus('published')
    await vi.waitFor(() => expect(writes).toEqual([expect.objectContaining({ slug: 'start', status: 'published' })]))
  })

  it('is sent as the start page slug once the parent page is removed', async () => {
    const { wrapper, writes } = await mount('pages', null, FREE, 'p7')
    await wrapper.findAll('input[type=text]')[2]!.setValue('')
    await wrapper.get('form').trigger('submit')
    await vi.waitFor(() => expect(writes).toEqual([expect.objectContaining({ slug: 'start' })]))
  })

  it('of a stored entry is left alone where the address names no start page', async () => {
    const { wrapper } = await mount('notes', null)
    expect(boundaryCast<EditorExpose>(wrapper.vm, 'json').canSave).toBe(false)
  })

  it('may be left out by a stored draft where the site has no start page, like every required field', async () => {
    const { writes, slug, save } = await mount('posts', 'first')
    await slug().setValue('')
    await save()
    await vi.waitFor(() => expect(writes).toEqual([expect.objectContaining({ slug: null })]))
  })

  it('is asked for before such an entry goes live', async () => {
    const { wrapper, writes, slug } = await mount('posts', 'first')
    await slug().setValue('')
    await boundaryCast<EditorExpose>(wrapper.vm, 'json').setStatus('published')
    await vi.waitFor(() => expect(wrapper.find('.ui-field__error').text()).toContain(en['validation.required']))
    expect(writes).toEqual([])
  })

  it('is a missing required field below a parent page, where it names no start page', async () => {
    const { wrapper, writes, previews, slug } = await mount('pages', 'about', TAKEN, 'p7')
    await slug().setValue('')
    expect(slug().attributes('required')).toBeDefined()
    expect(wrapper.text()).not.toContain(en['pageSettings.slugHomeHint'])
    await boundaryCast<EditorExpose>(wrapper.vm, 'json').setStatus('published')
    await vi.waitFor(() => expect(wrapper.find('.ui-field__error').text()).toContain(en['validation.required']))
    expect(writes).toEqual([])
    expect(previews).not.toContainEqual(expect.objectContaining({ slug: 'start' }))
  })

  it('stays empty where the address is optional, and no address is put in its place', async () => {
    const { writes, slug, save } = await mount('notes', 'first')
    await slug().setValue('')
    await save()
    await vi.waitFor(() => expect(writes).toEqual([expect.objectContaining({ slug: null })]))
  })

  it('shows the stored slug "start" as an address of its own where the site has no start page', async () => {
    const { slug } = await mount('posts', 'start')
    expect(slug().element).toHaveProperty('value', 'start')
  })
})

describe('an address of white space only', () => {
  it('is removed where the editor sees it, and the field says so', async () => {
    const { wrapper, slug } = await mount('posts', 'first')
    await slug().setValue('   ')
    await slug().trigger('blur')
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['field.slug.spacesRemoved']))
    expect(slug().element).toHaveProperty('value', '')
  })

  it('is named as removed although the save comes before the field is left', async () => {
    const { wrapper, writes, slug, save } = await mount('pages', 'about')
    await slug().setValue('  ')
    await save()
    await vi.waitFor(() => expect(writes).toEqual([expect.objectContaining({ slug: 'start' })]))
    expect(wrapper.text()).toContain(en['field.slug.spacesRemoved'])
  })

  it('is held by the required check although the field was not left', async () => {
    const { wrapper, writes, slug, save } = await mount('pages', 'about', FREE, 'p7')
    await slug().setValue('   ')
    await save()
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['field.slug.spacesRemoved']))
    expect(slug().element).toHaveProperty('value', '')
    await vi.waitFor(() => expect(writes).toEqual([expect.objectContaining({ slug: null })]))
  })
})
