import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { getQuery, readBody, setResponseStatus } from 'h3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h, ref } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema, Document } from '#kestrel-admin/types/api'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import type { EditorExpose } from '../utils/editor-expose'
import { registerFieldEmpty } from '../utils/field-empty'
import { restoreConsequences } from '../utils/revision-restore'
import { useEditForm } from './useEditForm'
import { useRestoreBaseline } from './useRestoreBaseline'

const DUE = 1_700_000_000_000

const { schema } = vi.hoisted(() => {
  const field = (type: string, rest: Partial<SerializedField> = {}): SerializedField => ({ type, required: false, unique: false, localized: false, ...rest })
  const choices = (...values: string[]) => ({ choices: values.map((value) => ({ value, label: value })) })
  const fields: Record<string, SerializedField> = {
    title: field('text', { required: true, localized: true }),
    due: field('datetime', { default: 1_700_000_000_000 }),
    tone: field('choice', { localized: true, default: 'calm', options: choices('calm', 'loud') }),
    level: field('choice', { required: true, options: choices('low', 'high') }),
    done: field('boolean', { default: true }),
    accent: field('swatch'),
    note: field('text', { default: 'News' }),
    period: field('dateRange'),
  }
  const collection = (name: string, over: Partial<AdminSchema['collections'][number]>): AdminSchema['collections'][number] => ({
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
    capabilities: {
      readAny: { method: 'GET', path: `/admin/${name}/:id` },
      create: { method: 'POST', path: `/${name}` },
      update: { method: 'PATCH', path: `/${name}/:id` },
    },
    ...over,
  })
  const copyPath = '/admin/reviewed/:id/working-copy'
  const schema: AdminSchema = {
    locales: { all: ['de', 'en'], primary: 'de', prefixPrimary: false },
    collections: [
      collection('events', {}),
      collection('reviewed', {
        fields: { ...fields, status: field('choice', { required: true, localized: true, options: choices('draft', 'published') }) },
        workflow: { field: 'status', live: 'published', draft: 'draft' },
        capabilities: {
          readAny: { method: 'GET', path: '/admin/reviewed/:id' },
          update: { method: 'PATCH', path: '/reviewed/:id' },
          publishStatus: { method: 'GET', path: '/admin/reviewed/:id/publish-status' },
          workingCopy: { method: 'GET', path: copyPath },
          saveWorkingCopy: { method: 'PUT', path: copyPath },
          applyWorkingCopy: { method: 'POST', path: `${copyPath}/apply` },
          discardWorkingCopy: { method: 'DELETE', path: copyPath },
        },
      }),
      collection('hours', { mode: 'single', capabilities: { get: { method: 'GET', path: '/hours' }, set: { method: 'PUT', path: '/hours' } } }),
      collection('settings', {
        mode: 'single',
        fields: { title: field('text', { required: true, localized: true }), mounts: field('mounts', { required: true, default: {} }) },
        capabilities: { get: { method: 'GET', path: '/settings' }, set: { method: 'PUT', path: '/settings' } },
      }),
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

type Fields = Record<string, unknown>
type Handler = Parameters<typeof registerEndpoint>[1]

const EMPTIED = { due: null, tone: null, level: null, done: null, accent: null, note: null, period: null }
const SHOWN_EMPTY = { due: null, tone: null, level: null, done: null, accent: null, note: '', period: { from: null, to: null } }
const STARTED = { due: DUE, tone: 'calm', level: 'low', done: true, accent: '#2266cc', note: 'News', period: { from: null, to: null } }

const unregisterAll: (() => void)[] = []
const serve = (path: string, handler: Handler) => { unregisterAll.push(registerEndpoint(path, handler)) }

beforeEach(() => registerFieldEmpty('swatch', () => '#2266cc'))
afterEach(() => {
  unregisterAll.splice(0).forEach((unregister) => unregister())
  registerFieldEmpty('swatch', () => null)
})

const entry = (over: Fields = {}): Document => boundaryCast<Document>({ id: 'e1', title: 'Fair', ...EMPTIED, createdAt: 0, updatedAt: 1, _translations: { de: true, en: false }, ...over }, 'json')

async function open(collection: string, id = 'e1', locale?: string): Promise<ReturnType<typeof useEditForm>> {
  let form: ReturnType<typeof useEditForm> | null = null
  const Host = defineComponent({
    async setup() {
      form = useEditForm({ collection, id, ...(locale === undefined ? {} : { locale }) })
      await form.ready
      return () => h('div')
    },
  })
  const wrapper = await mountSuspended(Host)
  unregisterAll.push(() => wrapper.unmount())
  if (!form) throw new Error('form did not mount')
  return form
}

function backend(path: string, write: { path: string, method: 'PATCH' | 'PUT' }, initial: Document) {
  let current = initial
  const bodies: Fields[] = []
  serve(path, { method: 'GET', handler: () => current })
  serve(write.path, {
    method: write.method,
    handler: async (event) => {
      const body = await readBody<Fields>(event)
      bodies.push(body)
      if (Number(getQuery(event).expectedUpdatedAt) !== current.updatedAt) {
        setResponseStatus(event, 409)
        return { error: 'stale', code: 'CONFLICT', retryable: false, details: { reason: 'stale', updatedAt: current.updatedAt } }
      }
      const { locale: _locale, ...fields } = body
      current = { ...current, ...fields, updatedAt: Number(current.updatedAt) + 1 }
      return current
    },
  })
  return {
    bodies,
    store: (fields: Fields) => { current = { ...current, ...fields, updatedAt: Number(current.updatedAt) + 10 } },
    current: () => current,
  }
}

const events = (stored: Document) => backend('/api/admin/events/e1', { path: '/api/events/e1', method: 'PATCH' }, stored)

describe('an entry whose fields are stored as null', () => {
  it('opens with them empty and unchanged, whatever a new entry would start with', async () => {
    events(entry())
    const form = await open('events')
    expect(form.values).toEqual({ title: 'Fair', ...SHOWN_EMPTY })
    expect(form.dirty.value).toBe(false)
    expect(form.canSave.value).toBe(false)
  })

  it('opens the same way in a collection with a workflow, and keeps its status', async () => {
    serve('/api/admin/reviewed/e1', { method: 'GET', handler: () => entry({ status: 'draft' }) })
    serve('/api/admin/reviewed/e1/working-copy', { method: 'GET', handler: () => null })
    serve('/api/admin/reviewed/e1/publish-status', { method: 'GET', handler: () => [] })
    const form = await open('reviewed')
    expect(form.values).toEqual({ title: 'Fair', status: 'draft', ...SHOWN_EMPTY })
    expect(form.dirty.value).toBe(false)
  })

  it('stays empty when another field is saved', async () => {
    const server = events(entry({ level: 'high' }))
    const form = await open('events')
    form.setField('title', 'Autumn fair')
    expect((await form.submit()).ok).toBe(true)
    expect(server.bodies).toEqual([{ locale: 'de', title: 'Autumn fair' }])
    expect(form.values).toMatchObject({ title: 'Autumn fair', ...SHOWN_EMPTY, level: 'high' })
  })

  it('stays empty right after the save that emptied it', async () => {
    const server = events(entry({ ...STARTED }))
    const form = await open('events')
    form.setField('due', null)
    form.setField('tone', null)
    expect((await form.submit()).ok).toBe(true)
    expect(server.bodies).toEqual([{ locale: 'de', due: null, tone: null }])
    expect(form.values).toMatchObject({ due: null, tone: null })
    expect(form.dirty.value).toBe(false)
  })

  it('stays empty when the save is merged with a change stored meanwhile', async () => {
    const server = events(entry({ level: 'high' }))
    const form = await open('events')
    server.store({ note: 'Bring a coat' })
    form.setField('title', 'Autumn fair')
    expect((await form.submit()).ok).toBe(true)
    expect(form.conflict.value).toBeNull()
    expect(server.current()).toMatchObject({ title: 'Autumn fair', note: 'Bring a coat', due: null, tone: null, done: null, accent: null })
  })

  it('lets a value stored meanwhile through the merge, and one emptied here beside it', async () => {
    const server = events(entry({ ...STARTED, tone: null }))
    const form = await open('events')
    server.store({ tone: 'loud' })
    form.setField('due', null)
    expect((await form.submit()).ok).toBe(true)
    expect(server.current()).toMatchObject({ due: null, tone: 'loud' })
    expect(form.values).toMatchObject({ due: null, tone: 'loud' })
  })
})

describe('a single entry whose fields are stored as null', () => {
  const hours = () => backend('/api/hours', { path: '/api/hours', method: 'PUT' }, entry({ level: 'high' }))

  it('opens with them empty and unchanged', async () => {
    hours()
    const form = await open('hours', 'hours')
    expect(form.values).toEqual({ title: 'Fair', ...SHOWN_EMPTY, level: 'high' })
    expect(form.dirty.value).toBe(false)
  })

  it('writes no default with the save of another field, although that save carries every field', async () => {
    const server = hours()
    const form = await open('hours', 'hours')
    form.setField('title', 'Winter hours')
    expect((await form.submit()).ok).toBe(true)
    expect(server.bodies).toEqual([{ locale: 'de', title: 'Winter hours', ...SHOWN_EMPTY, level: 'high' }])
  })

  it('can be saved without a value for a required field whose default is an empty map', async () => {
    const server = backend('/api/settings', { path: '/api/settings', method: 'PUT' }, boundaryCast<Document>({ id: 'settings', title: 'Fair', mounts: null, createdAt: 0, updatedAt: 1 }, 'json'))
    const form = await open('settings', 'settings')
    expect(form.dirty.value).toBe(false)
    form.setField('title', 'Winter fair')
    expect((await form.submit()).ok).toBe(true)
    expect(server.bodies).toEqual([{ locale: 'de', title: 'Winter fair', mounts: {} }])
  })

  it('starts with the defaults while it was never stored', async () => {
    serve('/api/hours', {
      method: 'GET',
      handler: (event) => {
        setResponseStatus(event, 404)
        return { error: 'hours not found', code: 'NOT_FOUND', retryable: false }
      },
    })
    const form = await open('hours', 'hours')
    expect(form.values).toEqual({ title: '', ...STARTED })
  })
})

describe('the defaults of a new entry and a new translation', () => {
  it('fill a new entry', async () => {
    const form = await open('events', 'new')
    expect(form.values).toEqual({ title: '', ...STARTED })
  })

  it('fill the localized fields of a new translation, and leave the shared ones as stored', async () => {
    const server = events(entry({ title: null, level: 'high' }))
    const form = await open('events', 'e1', 'en')
    expect(form.values).toEqual({ title: '', ...SHOWN_EMPTY, level: 'high', tone: 'calm' })
    expect(form.dirty.value).toBe(false)
    form.setField('title', 'Fair')
    expect((await form.submit()).ok).toBe(true)
    expect(server.bodies).toEqual([{ locale: 'en', title: 'Fair', tone: 'calm' }])
  })

  it('give way to a field that is empty in the language a translation is copied from', async () => {
    serve('/api/admin/events/e1', { method: 'GET', handler: (event) => (getQuery(event).locale === 'en' ? entry({ title: null }) : entry()) })
    const form = await open('events', 'e1', 'en')
    expect(form.values.tone).toBe('calm')
    expect(await form.copyTranslation('de', true)).toBe(true)
    expect(form.values).toMatchObject({ title: 'Fair', tone: null })
  })
})

describe('a version loaded into the form', () => {
  it('empties a field the version stores as null, and keeps the value of one the version does not know', async () => {
    events(entry({ ...STARTED, tone: 'loud', note: 'Bring a coat' }))
    const form = await open('events')
    form.loadSnapshot({ title: 'Fair', due: null, done: null, level: 'high', period: null })
    expect(form.values).toEqual({ title: 'Fair', due: null, done: null, level: 'high', period: { from: null, to: null }, tone: 'loud', accent: '#2266cc', note: 'Bring a coat' })
  })
})

describe('what restoring a version changes', () => {
  const sharedFields = (saved: Fields, snapshot: Fields): string[] => {
    const editor = boundaryCast<EditorExpose>({ savedValues: saved, fieldKeys: Object.keys(saved), blocksField: '' }, 'json')
    return restoreConsequences(snapshot, useRestoreBaseline('events', ref(editor)).value).flatMap((entry) => (entry.kind === 'shared' ? entry.fields : []))
  }

  it('names a field the version stores as null and the entry with the value of its default', () => {
    expect(sharedFields({ title: 'Fair', ...STARTED }, { title: 'Fair', ...EMPTIED, level: 'low' })).toEqual(['due', 'done', 'accent', 'note'])
  })

  it('names no field that is empty in both', () => {
    expect(sharedFields({ title: 'Fair', ...SHOWN_EMPTY }, { title: 'Fair', ...EMPTIED })).toEqual([])
  })
})

describe('a working copy whose fields are stored as null', () => {
  const copy = (snapshot: Fields) => ({ collection: 'reviewed', documentId: 'e1', locale: 'de', snapshot, updatedAt: 30, baseUpdatedAt: 1, baseRevisionId: null, mine: true })

  it('opens with them empty over the live entry, and saves them empty', async () => {
    const bodies: Fields[] = []
    serve('/api/admin/reviewed/e1', { method: 'GET', handler: () => entry({ ...STARTED, status: 'published' }) })
    serve('/api/admin/reviewed/e1/publish-status', { method: 'GET', handler: () => [] })
    const stored = { title: 'Fair', ...EMPTIED, level: 'high', status: 'published' }
    serve('/api/admin/reviewed/e1/working-copy', { method: 'GET', handler: () => copy(stored) })
    serve('/api/admin/reviewed/e1/working-copy', {
      method: 'PUT',
      handler: async (event) => {
        const body = await readBody<Fields>(event)
        bodies.push(body)
        return { ...copy({ ...stored, ...body }), updatedAt: 31 }
      },
    })
    const form = await open('reviewed')
    expect(form.values).toMatchObject({ ...SHOWN_EMPTY, level: 'high', status: 'published' })
    expect(form.dirty.value).toBe(false)
    form.setField('title', 'Autumn fair')
    expect((await form.submit()).ok).toBe(true)
    expect(bodies).toEqual([{ locale: 'de', title: 'Autumn fair', ...SHOWN_EMPTY, level: 'high' }])
    expect(form.values).toMatchObject({ ...SHOWN_EMPTY, level: 'high' })
  })
})
