import { plainText } from '../utils/display-text'
import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { getQuery, readBody, setResponseStatus } from 'h3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h, ref } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema, Document } from '#kestrel-admin/types/api'
import type { Condition, SerializedField } from '#kestrel-admin/types/kestrel'
import { isFieldVisible } from '#kestrel-admin/utils/kestrel'
import type { EditorExpose } from '../utils/editor-expose'
import { registerFieldEmpty } from '../utils/field-empty'
import { en } from '../i18n/en'
import { interpolate } from '#kestrel-admin/composables/useT'
import { restoreConsequences } from '../utils/revision-restore'
import { useEditForm } from './useEditForm'
import { useRestoreBaseline } from './useRestoreBaseline'

const DUE = 1_700_000_000_000

const { schema } = vi.hoisted(() => {
  const field = (type: string, rest: Partial<SerializedField> = {}): SerializedField => ({
    type,
    required: false,
    unique: false,
    localized: false,
    ...rest,
  })
  const choices = (...values: string[]) => ({ choices: values.map((value) => ({ value, label: value })) })
  const fields: Record<string, SerializedField> = {
    title: field('text', { required: true, localized: true }),
    due: field('datetime', { default: 1_700_000_000_000 }),
    tone: field('choice', { localized: true, default: 'calm', options: choices('calm', 'loud') }),
    level: field('choice', { required: true, options: choices('low', 'high') }),
    done: field('boolean', { default: true }),
    accent: field('swatch'),
    note: field('text', { default: 'News', options: { maxLength: 40 } }),
    period: field('dateRange'),
    abroad: field('boolean'),
    reason: field('text', { condition: { field: 'abroad', is: false } }),
  }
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
    capabilities: {
      readAny: { method: 'GET', path: `/admin/${name}/:id` },
      create: { method: 'POST', path: `/${name}` },
      update: { method: 'PATCH', path: `/${name}/:id` },
      translationState: { method: 'GET', path: `/admin/state/${name}/:id` },
    },
    ...over,
  })
  const hallFields = {
    title: field('text', { required: true, localized: true }),
    hint: field('text', { localized: true }),
    intro: field('richtext', { localized: true }),
    remark: field('text'),
  }
  const copyPath = '/admin/reviewed/:id/working-copy'
  const schema: AdminSchema = {
    locales: { all: ['de', 'en'], primary: 'de', prefixPrimary: false },
    collections: [
      collection('events', {}),
      collection('checked', {
        fields: Object.fromEntries(
          Object.entries(fields).map(([name, def]) => [
            name,
            { ...def, required: name !== 'period' && name !== 'reason' },
          ]),
        ),
      }),
      collection('reviewed', {
        fields: {
          ...fields,
          status: field('choice', { required: true, localized: true, options: choices('draft', 'published') }),
        },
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
      collection('stages', {
        fields: {
          ...fields,
          status: field('choice', { required: true, localized: true, options: choices('draft', 'published') }),
        },
        workflow: { field: 'status', live: 'published', draft: 'draft' },
      }),
      collection('gated', {
        fields: {
          title: field('text', { required: true }),
          code: field('text', { required: true, condition: { field: 'title', is: 'Seven' } }),
          status: field('choice', { required: true, options: choices('draft', 'published') }),
        },
        workflow: { field: 'status', live: 'published', draft: 'draft' },
      }),
      collection('hours', {
        mode: 'single',
        capabilities: { get: { method: 'GET', path: '/hours' }, set: { method: 'PUT', path: '/hours' } },
      }),
      collection('halls', { fields: hallFields }),
      collection('venue', {
        mode: 'single',
        fields: hallFields,
        capabilities: { get: { method: 'GET', path: '/venue' }, set: { method: 'PUT', path: '/venue' } },
      }),
      collection('kiosk', {
        mode: 'single',
        fields: {
          title: field('text', { required: true, localized: true }),
          sign: field('text', { localized: true, default: 'Shop' }),
          open: field('boolean', { localized: true }),
          hint: field('text', { localized: true }),
        },
        capabilities: { get: { method: 'GET', path: '/kiosk' }, set: { method: 'PUT', path: '/kiosk' } },
      }),
      collection('settings', {
        mode: 'single',
        fields: {
          title: field('text', { required: true, localized: true }),
          mounts: field('mounts', { required: true, default: {} }),
        },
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

const EMPTIED = {
  due: null,
  tone: null,
  level: null,
  done: null,
  accent: null,
  note: null,
  period: null,
  abroad: null,
  reason: null,
}
const SHOWN_EMPTY = {
  due: null,
  tone: null,
  level: null,
  done: null,
  accent: null,
  note: '',
  period: { from: null, to: null },
  abroad: null,
  reason: '',
}
const SENT_UNTOUCHED = { ...SHOWN_EMPTY, note: null, period: null, reason: null }
const STARTED = {
  due: DUE,
  tone: 'calm',
  level: 'low',
  done: true,
  accent: '#2266cc',
  note: 'News',
  period: { from: null, to: null },
  abroad: false,
  reason: '',
}

const unregisterAll: (() => void)[] = []
const serve = (path: string, handler: Handler) => {
  unregisterAll.push(registerEndpoint(path, handler))
}

beforeEach(() => registerFieldEmpty('swatch', () => '#2266cc'))
afterEach(() => {
  unregisterAll.splice(0).forEach((unregister) => unregister())
  registerFieldEmpty('swatch', () => null)
})

const entry = (over: Fields = {}): Document =>
  boundaryCast<Document>(
    {
      id: 'e1',
      title: 'Fair',
      ...EMPTIED,
      createdAt: 0,
      updatedAt: 1,
      _translations: { de: true, en: false },
      ...over,
    },
    'json',
  )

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

function stateOf(row: Document) {
  const locales = Object.fromEntries(
    Object.entries(row._translations ?? {}).map(([locale, there]) => [
      locale,
      { translated: there, stored: there, changedAt: null, basedOn: null, stale: false },
    ]),
  )
  return { id: row.id, source: 'de', sourceChangedAt: null, locales }
}

function backend(path: string, write: { path: string; method: 'PATCH' | 'PUT' }, initial: Document) {
  let current = initial
  const bodies: Fields[] = []
  serve(path, { method: 'GET', handler: () => current })
  if (path.startsWith('/api/admin/'))
    serve(path.replace('/api/admin/', '/api/admin/state/'), { method: 'GET', handler: () => stateOf(current) })
  serve(write.path, {
    method: write.method,
    handler: async (event) => {
      const body = await readBody<Fields>(event)
      bodies.push(body)
      if (Number(getQuery(event).expectedUpdatedAt) !== current.updatedAt) {
        setResponseStatus(event, 409)
        return {
          error: 'stale',
          code: 'CONFLICT',
          retryable: false,
          details: { reason: 'stale', updatedAt: current.updatedAt },
        }
      }
      const { locale: _locale, ...fields } = body
      current = { ...current, ...fields, updatedAt: Number(current.updatedAt) + 1 }
      return current
    },
  })
  return {
    bodies,
    store: (fields: Fields) => {
      current = { ...current, ...fields, updatedAt: Number(current.updatedAt) + 10 }
    },
    current: () => current,
  }
}

const events = (stored: Document) =>
  backend('/api/admin/events/e1', { path: '/api/events/e1', method: 'PATCH' }, stored)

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
    expect(server.current()).toMatchObject({
      title: 'Autumn fair',
      note: 'Bring a coat',
      due: null,
      tone: null,
      done: null,
      accent: null,
    })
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

function reviewed(over: Fields, stored: Fields | null = null) {
  const sent: { path: string; body?: Fields }[] = []
  let page = entry(over)
  let copy =
    stored === null
      ? null
      : {
          collection: 'reviewed',
          documentId: 'e1',
          locale: 'de',
          snapshot: stored,
          updatedAt: 30,
          baseUpdatedAt: 1,
          baseRevisionId: null,
          mine: true,
        }
  serve('/api/admin/reviewed/e1', { method: 'GET', handler: () => page })
  serve('/api/admin/reviewed/e1/publish-status', { method: 'GET', handler: () => [] })
  serve('/api/admin/reviewed/e1/working-copy', { method: 'GET', handler: () => copy })
  serve('/api/admin/reviewed/e1/working-copy', {
    method: 'PUT',
    handler: async (event) => {
      const { locale: _locale, ...body } = await readBody<Fields>(event)
      sent.push({ path: 'copy', body })
      copy = {
        collection: 'reviewed',
        documentId: 'e1',
        locale: 'de',
        snapshot: { ...page, ...body },
        updatedAt: 31,
        baseUpdatedAt: 1,
        baseRevisionId: null,
        mine: true,
      }
      return copy
    },
  })
  serve('/api/admin/reviewed/e1/working-copy/apply', {
    method: 'POST',
    handler: () => {
      sent.push({ path: 'apply' })
      return page
    },
  })
  serve('/api/reviewed/e1', {
    method: 'PATCH',
    handler: async (event) => {
      const { locale: _locale, ...body } = await readBody<Fields>(event)
      sent.push({ path: 'page', body })
      page = { ...page, ...body, updatedAt: Number(page.updatedAt) + 1 }
      return page
    },
  })
  return sent
}

describe('a required field that is stored empty', () => {
  const GAP = { level: en['validation.requiredLive'] }

  it('is marked by the save of a draft, which goes through without writing it', async () => {
    const sent = reviewed({ status: 'draft' })
    const form = await open('reviewed')
    expect(form.gaps.value).toEqual({})
    expect(form.dirty.value).toBe(false)
    form.setField('title', 'Autumn fair')
    expect((await form.submit()).ok).toBe(true)
    expect(sent).toEqual([{ path: 'page', body: { title: 'Autumn fair' } }])
    expect(form.gaps.value).toEqual(GAP)
    expect(form.errors.level).toBeFalsy()
    expect(form.formError.value).toBe('')
    form.setField('level', 'low')
    expect(form.gaps.value).toEqual({})
  })

  it('refuses the save that publishes the draft', async () => {
    const sent = reviewed({ status: 'draft' })
    const form = await open('reviewed')
    expect((await form.setStatus('published')).ok).toBe(false)
    expect(sent).toEqual([])
    expect(form.errors.level).toBe(en['validation.required'])
    expect(form.values.status).toBe('draft')
    form.setField('title', 'Autumn fair')
    expect((await form.submit()).ok).toBe(true)
    expect(form.errors.level).toBeFalsy()
    expect(form.gaps.value).toEqual(GAP)
  })

  it('saves a draft with a required field the editor emptied now as null, and says where one is missing', async () => {
    const sent = reviewed({ status: 'draft', level: 'high' })
    const form = await open('reviewed')
    form.setField('level', null)
    expect((await form.submit()).ok).toBe(true)
    expect(sent).toEqual([{ path: 'page', body: { level: null } }])
    expect(form.errors.level).toBeFalsy()
    expect(form.gaps.value).toEqual(GAP)
  })

  it('saves a required text the editor emptied as an empty text, which keeps the language of the draft', async () => {
    const sent = reviewed({ status: 'draft' })
    const form = await open('reviewed')
    form.setField('title', '')
    expect((await form.submit()).ok).toBe(true)
    expect(sent).toEqual([{ path: 'page', body: { title: '' } }])
    expect(form.gaps.value).toEqual({ title: en['validation.requiredLive'], ...GAP })
  })

  it('refuses a new entry, a draft included', async () => {
    const created = await open('stages', 'new')
    created.setField('title', 'Fair')
    created.setField('level', null)
    expect((await created.submit()).ok).toBe(false)
    expect(created.errors.level).toBe(en['validation.required'])
  })

  it('names what hides a required field that keeps a new draft from being created', async () => {
    const created = await open('gated', 'new')
    created.setField('title', 'Fair')
    expect((await created.submit()).ok).toBe(false)
    const hidden = interpolate(en['gaps.hiddenBy'], { fields: 'Title' })
    expect(plainText(created.formError.value)).toContain(`Code ${hidden}`)
    expect(plainText(created.formError.value)).toContain(interpolate(en['gaps.fix.hidden'], { fields: 'Title' }))
    created.setField('title', 'Fair day')
    expect(plainText(created.formError.value)).toContain(`Code ${hidden}`)
  })

  it('saves a new translation of a draft with a required field left empty', async () => {
    const server = backend(
      '/api/admin/stages/e1',
      { path: '/api/stages/e1', method: 'PATCH' },
      entry({ title: null, level: 'high', status: 'draft' }),
    )
    const translated = await open('stages', 'e1', 'en')
    translated.setField('note', 'Bring a coat')
    expect((await translated.submit()).ok).toBe(true)
    expect(translated.errors.title).toBeFalsy()
    expect(server.bodies).toHaveLength(1)
  })

  it('refuses a save that stays live, where the collection has no working copies', async () => {
    const server = backend(
      '/api/admin/stages/e1',
      { path: '/api/stages/e1', method: 'PATCH' },
      entry({ status: 'published' }),
    )
    const form = await open('stages')
    form.setField('title', 'Autumn fair')
    expect((await form.submit()).ok).toBe(false)
    expect(form.errors.level).toBe(en['validation.required'])
    expect(plainText(form.formError.value)).toContain(en['gaps.previousOnline'])
    expect((await form.setStatus('draft')).ok).toBe(true)
    expect(server.bodies).toEqual([{ locale: 'de', title: 'Autumn fair', status: 'draft' }])
    expect(form.gaps.value).toEqual(GAP)
  })

  it('refuses every save of an entry without a workflow, and of a single', async () => {
    const plain = events(entry())
    const form = await open('events')
    form.setField('title', 'Autumn fair')
    expect((await form.submit()).ok).toBe(false)
    expect(plain.bodies).toEqual([])
    expect(form.errors.level).toBe(en['validation.required'])
    const server = backend('/api/hours', { path: '/api/hours', method: 'PUT' }, entry())
    const single = await open('hours', 'hours')
    single.setField('title', 'Winter hours')
    expect((await single.submit()).ok).toBe(false)
    expect(server.bodies).toEqual([])
    expect(single.errors.level).toBe(en['validation.required'])
  })

  it('refuses the save whatever a new entry would start with: a choice, a boolean, a default or the empty value of its type', async () => {
    const server = backend('/api/admin/checked/e1', { path: '/api/checked/e1', method: 'PATCH' }, entry())
    const form = await open('checked')
    form.setField('title', 'Autumn fair')
    expect((await form.submit()).ok).toBe(false)
    expect(server.bodies).toEqual([])
    expect(
      Object.keys(form.errors)
        .filter((name) => form.errors[name])
        .sort(),
    ).toEqual(['abroad', 'accent', 'done', 'due', 'level', 'note', 'tone'])
  })

  it('is marked by the save of a working copy, and refuses to take that copy live', async () => {
    const sent = reviewed({ ...STARTED, status: 'published' }, { title: 'Fair', ...EMPTIED, status: 'published' })
    const form = await open('reviewed')
    form.setField('title', 'Autumn fair')
    expect((await form.submit()).ok).toBe(true)
    expect(sent).toMatchObject([{ path: 'copy', body: { title: 'Autumn fair', level: null } }])
    expect(form.gaps.value).toEqual(GAP)
    expect(await form.applyWorkingCopy()).toBe(false)
    expect(sent).toHaveLength(1)
    expect(form.errors.level).toBe(en['validation.required'])
    expect(form.formError.value).toEqual({
      message: `${en['editor.notApplied']} ${en['gaps.copyKept']} ${en['gaps.previousOnline']} ${en['gaps.emptyList_one']}`,
      lines: ['Level'],
      fix: en['gaps.fix.fields_one'],
      places: [{ label: 'Level', pointer: '/level' }],
    })
    expect(form.formErrorTone.value).toBe('warning')
    form.setField('level', 'low')
    expect(await form.applyWorkingCopy()).toBe(true)
    expect(sent.map((entry) => entry.path)).toEqual(['copy', 'copy', 'apply'])
  })
})

describe('applying a working copy whose save is refused', () => {
  it('reports it, so the editor leads to the field', async () => {
    const sent = reviewed({ ...STARTED, status: 'published' }, { title: 'Fair', ...STARTED, status: 'published' })
    const form = await open('reviewed')
    form.setField('note', 'x'.repeat(41))
    expect(await form.applyWorkingCopy()).toBe(false)
    expect(sent).toEqual([])
    expect(form.limitPlaces.value).toMatchObject([
      {
        pointer: '/note',
        blocking: true,
        message: `${interpolate(en['validation.overLength'], { n: 41, max: 40 })}\n${en['fix.label']}: ${en['validation.overLength.fix']}`,
      },
    ])
    expect(form.errors.note).toContain(interpolate(en['validation.overLength'], { n: 41, max: 40 }))
    form.setField('note', 'Bring a coat')
    expect(await form.applyWorkingCopy()).toBe(true)
    expect(sent.map((entry) => entry.path)).toEqual(['copy', 'apply'])
  })
})

describe('taking an entry offline after a save was refused', () => {
  it('names a text above its longest length among the refused fields', async () => {
    events(entry({ level: 'high' }))
    const form = await open('events')
    form.setField('note', 'x'.repeat(41))
    expect((await form.submit()).ok).toBe(false)
    expect(plainText(form.takeRefusal().text)).toContain(
      `Note: ${interpolate(en['validation.overLength'], { n: 41, max: 40 })}`,
    )
  })
})

describe('a field shown while another one is off', () => {
  it('is hidden while that one has no value', async () => {
    const shown = async (abroad: boolean | null) => {
      events(entry({ abroad, level: 'high' }))
      const form = await open('events')
      return isFieldVisible(form.fields.value.reason, form.values)
    }
    expect(await shown(false)).toBe(true)
    expect(await shown(true)).toBe(false)
    expect(await shown(null)).toBe(false)
  })
})

describe('a field shown for the value a new entry starts with', () => {
  const START: [string, unknown][] = [
    ['tone', 'calm'],
    ['level', 'low'],
    ['done', true],
    ['abroad', false],
    ['note', 'News'],
    ['accent', '#2266cc'],
  ]

  it.each(START)('is hidden while %s is stored empty, unless its condition names that too', async (name, start) => {
    const is = boundaryCast<string | boolean>(start, 'json')
    const shown = async (stored: unknown, condition: Condition) => {
      events(entry({ [name]: stored }))
      return isFieldVisible({ condition }, (await open('events')).values)
    }
    expect(await shown(start, { field: name, is })).toBe(true)
    expect(await shown(null, { field: name, is })).toBe(false)
    expect(await shown(null, { field: name, op: { ne: is } })).toBe(true)
    expect(
      await shown(null, {
        or: [
          { field: name, is },
          { field: name, op: { empty: true } },
        ],
      }),
    ).toBe(true)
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
    expect(server.bodies).toEqual([{ locale: 'de', title: 'Winter hours', ...SENT_UNTOUCHED, level: 'high' }])
  })

  it('sends a text as empty that the editor emptied, and as null one that was typed and deleted again', async () => {
    const server = backend('/api/hours', { path: '/api/hours', method: 'PUT' }, entry({ level: 'high', note: 'News' }))
    const form = await open('hours', 'hours')
    form.setField('note', '')
    form.setField('reason', 'Rain')
    form.setField('reason', '')
    expect((await form.submit()).ok).toBe(true)
    expect(server.bodies).toEqual([{ locale: 'de', title: 'Fair', ...SENT_UNTOUCHED, level: 'high', note: '' }])
  })

  it('can be saved without a value for a required field whose default is an empty map', async () => {
    const server = backend(
      '/api/settings',
      { path: '/api/settings', method: 'PUT' },
      boundaryCast<Document>({ id: 'settings', title: 'Fair', mounts: null, createdAt: 0, updatedAt: 1 }, 'json'),
    )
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

  const hall = (over: Fields) =>
    boundaryCast<Document>(
      {
        id: 'h1',
        remark: null,
        title: null,
        hint: null,
        intro: null,
        createdAt: 0,
        updatedAt: 1,
        _translations: { de: true, en: over.title !== undefined },
        ...over,
      },
      'json',
    )

  it('send every localized text of the new translation of an entry, an empty one as empty', async () => {
    const server = backend('/api/admin/halls/h1', { path: '/api/halls/h1', method: 'PATCH' }, hall({}))
    const form = await open('halls', 'h1', 'en')
    form.setField('title', 'Hall')
    expect((await form.submit()).ok).toBe(true)
    expect(server.bodies).toEqual([{ locale: 'en', title: 'Hall', hint: '', intro: '' }])
  })

  it('send every localized text of a new translation again after the entry was saved elsewhere meanwhile', async () => {
    const server = backend('/api/admin/halls/h1', { path: '/api/halls/h1', method: 'PATCH' }, hall({}))
    const form = await open('halls', 'h1', 'en')
    form.setField('title', 'Hall')
    server.store({ remark: 'elsewhere' })
    if (!(await form.submit()).ok) expect((await form.submit()).ok).toBe(true)
    expect(server.bodies.length).toBeGreaterThan(1)
    expect(server.bodies.at(-1)).toEqual({ locale: 'en', title: 'Hall', hint: '', intro: '' })
  })

  it('know what is stored again after the stored version replaces the form', async () => {
    const server = backend(
      '/api/admin/halls/h1',
      { path: '/api/halls/h1', method: 'PATCH' },
      hall({ title: 'Old hall' }),
    )
    const form = await open('halls', 'h1', 'en')
    form.setField('title', 'Mine')
    server.store({ title: 'Theirs' })
    expect((await form.submit()).ok).toBe(false)
    form.takeStored()
    await vi.waitFor(() => expect(form.stored.value).toEqual({ de: true, en: true }))
  })

  it('send every localized text of a translation that holds a status alone', async () => {
    const server = backend(
      '/api/admin/stages/e1',
      { path: '/api/stages/e1', method: 'PATCH' },
      entry({ title: null, level: 'high', status: 'draft' }),
    )
    const form = await open('stages', 'e1', 'en')
    form.setField('title', 'Fair')
    expect((await form.submit()).ok).toBe(true)
    expect(server.bodies).toEqual([expect.objectContaining({ locale: 'en', title: 'Fair', tone: 'calm' })])
  })

  it('send every localized text of a new translation while the translation state cannot be read', async () => {
    const server = backend('/api/admin/halls/h1', { path: '/api/halls/h1', method: 'PATCH' }, hall({}))
    serve('/api/admin/state/halls/h1', {
      method: 'GET',
      handler: (event) => {
        setResponseStatus(event, 500)
        return { error: 'boom', code: 'INTERNAL', retryable: false }
      },
    })
    const form = await open('halls', 'h1', 'en')
    expect(form.missingTranslation.value).toBe(false)
    form.setField('title', 'Hall')
    expect((await form.submit()).ok).toBe(true)
    expect(server.bodies).toEqual([{ locale: 'en', title: 'Hall', hint: '', intro: '' }])
  })

  it.each([
    ['nothing is stored in the language', {}, { hint: null, intro: null }],
    ['a part of it is stored', { intro: 'Welcome' }, { hint: null, intro: 'Welcome' }],
    ['an emptied text is stored', { title: 'Old hall', intro: '' }, { hint: null, intro: '' }],
  ])(
    'leave a text of a single entry that was never written as null, for that shows the text of the default language: %s',
    async (_, stored, sent) => {
      const server = backend('/api/venue', { path: '/api/venue', method: 'PUT' }, hall(stored))
      const form = await open('venue', 'venue', 'en')
      form.setField('title', 'Hall')
      expect((await form.submit()).ok).toBe(true)
      expect(server.bodies).toEqual([{ locale: 'en', remark: null, title: 'Hall', ...sent }])
    },
  )

  it.each([
    ['nobody touched', [], 'Shop'],
    ['typed again', ['Shops', 'Shop'], 'Shop'],
    ['emptied', [''], ''],
  ])('are sent as shown for a single entry never saved in the language, with a default %s', async (_, typed, sent) => {
    const stored = boundaryCast<Document>(
      {
        id: 'k1',
        title: null,
        sign: null,
        open: null,
        hint: null,
        createdAt: 0,
        updatedAt: 1,
        _translations: { de: true, en: false },
      },
      'json',
    )
    const server = backend('/api/kiosk', { path: '/api/kiosk', method: 'PUT' }, stored)
    const form = await open('kiosk', 'kiosk', 'en')
    expect(form.values).toEqual({ title: '', sign: 'Shop', open: false, hint: '' })
    form.setField('title', 'Kiosk')
    for (const text of typed) form.setField('sign', text)
    expect((await form.submit()).ok).toBe(true)
    expect(server.bodies).toEqual([{ locale: 'en', title: 'Kiosk', sign: sent, open: false, hint: null }])
  })

  it.each([
    ['de', ''],
    ['fr', null],
  ])('send a text that is empty in %s, which the translation is copied from, as %j', async (source, sent) => {
    const server = backend('/api/admin/halls/h1', { path: '/api/halls/h1', method: 'PATCH' }, hall({}))
    const form = await open('halls', 'h1', 'en')
    server.store({ title: 'Halle' })
    expect(await form.copyTranslation(source, true)).toBe(true)
    expect(form.values.title).toBe('Halle')
    await form.submit()
    expect(server.bodies.at(-1)).toEqual({ locale: 'en', title: 'Halle', hint: sent, intro: sent })
  })

  it('take a text emptied elsewhere as empty, though the form shows both the same', async () => {
    const server = backend('/api/venue', { path: '/api/venue', method: 'PUT' }, hall({ title: 'Old hall' }))
    const form = await open('venue', 'venue', 'en')
    form.setField('title', 'Hall')
    server.store({ intro: '' })
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.waitFor(() => expect(form.expectedUpdatedAt.value).toBe(11))
    expect((await form.submit()).ok).toBe(true)
    expect(server.bodies).toEqual([{ locale: 'en', remark: null, title: 'Hall', hint: null, intro: '' }])
  })

  it('give way to a field that is empty in the language a translation is copied from', async () => {
    serve('/api/admin/events/e1', {
      method: 'GET',
      handler: (event) => (getQuery(event).locale === 'en' ? entry({ title: null }) : entry()),
    })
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
    expect(form.values).toEqual({
      title: 'Fair',
      due: null,
      done: null,
      level: 'high',
      period: { from: null, to: null },
      tone: 'loud',
      accent: '#2266cc',
      note: 'Bring a coat',
      abroad: false,
      reason: '',
    })
  })
})

describe('a version loaded into the form and saved', () => {
  it('sends the fields the version stores as null as null, until the editor writes into them', async () => {
    const server = events(entry({ ...STARTED, level: 'high', note: 'Bring a coat', reason: 'Rain' }))
    const form = await open('events')
    form.loadSnapshot({ title: 'Fair', note: null, reason: null })
    form.setField('reason', 'Snow')
    form.setField('reason', '')
    expect((await form.submit()).ok).toBe(true)
    expect(server.bodies).toEqual([{ locale: 'de', note: null, reason: '' }])
  })

  it('still sends its null when the save is merged with a change stored meanwhile', async () => {
    const server = events(entry({ ...STARTED, level: 'high', note: 'Bring a coat' }))
    const form = await open('events')
    form.loadSnapshot({ title: 'Fair', note: null })
    server.store({ tone: 'loud' })
    expect((await form.submit()).ok).toBe(true)
    expect(server.bodies.at(-1)).toEqual({ locale: 'de', note: null })
    expect(server.current()).toMatchObject({ note: null, tone: 'loud' })
  })

  it('sends a text as it is again once the loading is undone', async () => {
    const server = events(entry({ ...STARTED, level: 'high', note: 'Bring a coat' }))
    const form = await open('events')
    form.loadSnapshot({ title: 'Fair', note: null })
    while (form.canUndo.value) form.undo()
    expect(form.values.note).toBe('Bring a coat')
    form.setField('note', '')
    expect((await form.submit()).ok).toBe(true)
    expect(server.bodies).toEqual([{ locale: 'de', note: '' }])
  })
})

describe('what restoring a version changes', () => {
  const sharedFields = (saved: Fields, snapshot: Fields): string[] => {
    const editor = boundaryCast<EditorExpose>(
      { savedValues: saved, fieldKeys: Object.keys(saved), blocksField: '' },
      'json',
    )
    return restoreConsequences(snapshot, useRestoreBaseline('events', ref(editor)).value).flatMap((entry) =>
      entry.kind === 'shared' ? entry.fields : [],
    )
  }

  it('names a field the version stores as null and the entry with the value of its default', () => {
    expect(sharedFields({ title: 'Fair', ...STARTED }, { title: 'Fair', ...EMPTIED, level: 'low' })).toEqual([
      'due',
      'done',
      'accent',
      'note',
      'abroad',
    ])
  })

  it('names no field that is empty in both', () => {
    expect(sharedFields({ title: 'Fair', ...SHOWN_EMPTY }, { title: 'Fair', ...EMPTIED })).toEqual([])
  })
})

describe('a working copy left beside a draft', () => {
  it('brings its null into the form as null, and a value it holds as that value', async () => {
    const sent = reviewed(
      { ...STARTED, status: 'draft', level: 'high', note: 'Bring a coat', reason: 'Rain' },
      { title: 'Fair', ...STARTED, level: 'high', note: null, reason: '' },
    )
    const form = await open('reviewed')
    await form.copyLoad.load()
    expect(form.copyLoad.conflict.value?.kind).toBe('overlap')
    form.copyLoad.takeCopyVersion()
    expect(form.values).toMatchObject({ note: '', reason: '' })
    expect((await form.submit()).ok).toBe(true)
    expect(sent.filter(({ path }) => path === 'page')).toEqual([{ path: 'page', body: { note: null, reason: '' } }])
  })
})

describe('a working copy whose fields are stored as null', () => {
  const copy = (snapshot: Fields) => ({
    collection: 'reviewed',
    documentId: 'e1',
    locale: 'de',
    snapshot,
    updatedAt: 30,
    baseUpdatedAt: 1,
    baseRevisionId: null,
    mine: true,
  })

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
    expect(bodies).toEqual([{ locale: 'de', title: 'Autumn fair', ...SENT_UNTOUCHED, level: 'high' }])
    expect(form.values).toMatchObject({ ...SHOWN_EMPTY, level: 'high' })
  })
})
