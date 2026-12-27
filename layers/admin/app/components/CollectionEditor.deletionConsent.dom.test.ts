import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { getQuery, readBody, setResponseStatus } from 'h3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import { undeclaredLossIn } from '#kestrel-core/undeclared'
import type { AdminSchema, Document } from '#kestrel-admin/types/api'
import type { SerializedBlock, SerializedField } from '#kestrel-admin/types/kestrel'
import { answerQuestion, currentQuestion } from '#kestrel-admin/composables/useConfirmQuestion'
import { en } from '#kestrel-admin/i18n/en'
import type { BlockTreeCtx } from '../utils/block-tree'
import type { EditorExpose } from '../utils/editor-expose'
import BlockTree from './BlockTree.vue'
import CollectionEditor from './CollectionEditor.vue'

const { schema, card } = vi.hoisted(() => {
  const field = (type: string, rest: Partial<SerializedField> = {}): SerializedField => ({
    type,
    required: false,
    unique: false,
    localized: false,
    ...rest,
  })
  const link = {
    type: 'object',
    properties: { type: {}, label: {}, url: {}, email: {}, tel: {}, collection: {}, id: {}, hash: {} },
    additionalProperties: false,
  }
  const card: SerializedBlock = { name: 'card', label: 'Card', fields: { text: field('text', { label: 'Text' }) } }
  const pages: AdminSchema['collections'][number] = {
    name: 'pages',
    mode: 'multi',
    translatable: false,
    routed: false,
    published: false,
    hasSlug: false,
    seo: false,
    status: true,
    layoutField: false,
    nav: true,
    placement: 'rail',
    blocks: { enabled: true },
    editor: 'blocks',
    fields: {
      name: field('text', { label: 'Name' }),
      more: field('link', { label: 'More', schema: link }),
      status: field('choice', {
        label: 'Status',
        options: {
          choices: [
            { value: 'draft', label: 'draft' },
            { value: 'published', label: 'published' },
          ],
        },
      }),
      body: field('json', { label: 'Body' }),
    },
    fieldLayout: [
      { kind: 'row', fields: ['name'], tracks: [1] },
      { kind: 'row', fields: ['more'], tracks: [1] },
      { kind: 'row', fields: ['status'], tracks: [1] },
    ],
    editorOwned: ['body'],
    workflow: { field: 'status', live: 'published', draft: 'draft' },
    capabilities: {
      readAny: { method: 'GET', path: '/admin/pages/:id' },
      update: { method: 'PATCH', path: '/pages/:id' },
      workingCopy: { method: 'GET', path: '/admin/pages/:id/working-copy' },
      saveWorkingCopy: { method: 'PUT', path: '/admin/pages/:id/working-copy' },
      applyWorkingCopy: { method: 'POST', path: '/admin/pages/:id/working-copy/apply' },
      discardWorkingCopy: { method: 'DELETE', path: '/admin/pages/:id/working-copy' },
    },
  }
  const schema: AdminSchema = {
    locales: { all: ['de'], primary: 'de', prefixPrimary: false },
    collections: [pages],
    features: [],
    capabilities: {},
  }
  return { schema, card }
})

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))
vi.mock('#kestrel/blocks', () => ({ blockDefinitions: [card] }))

type Fields = Record<string, unknown>
type H3Event = Parameters<typeof getQuery>[0]

const model = { fields: schema.collections[0]?.fields ?? {}, blocks: [card], blocksField: 'body', fieldTypes: {} }
const cleanups: (() => void)[] = []
let page: Document
let copy: { snapshot: Fields; updatedAt: number; base: Fields } | null
let events: string[]
let beforeWrite: (() => void | Promise<void>) | null

function refuse(event: H3Event, details: Fields) {
  setResponseStatus(event, 409)
  return { error: 'no', code: 'CONFLICT', details }
}

function refusal(event: H3Event, written: Fields, current: number | undefined) {
  const { dropUndeclared, expectedUpdatedAt } = getQuery(event)
  events.push(`sent ${dropUndeclared === undefined ? 'without a number' : String(dropUndeclared)}`)
  if (Number(expectedUpdatedAt) !== current) return refuse(event, { reason: 'stale', updatedAt: current })
  const loss = undeclaredLossIn(page, written, model)
  return loss !== null && String(loss.total) !== dropUndeclared
    ? refuse(event, { reason: 'undeclared', ...loss })
    : null
}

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
  copy = null
  events = []
  beforeWrite = null
  const view = () =>
    copy === null
      ? null
      : {
          collection: 'pages',
          documentId: 'p1',
          locale: 'de',
          snapshot: copy.snapshot,
          updatedAt: copy.updatedAt,
          baseUpdatedAt: 1,
          bytes: 10,
          baseRevisionId: null,
          mine: true,
        }
  cleanups.push(
    registerEndpoint('/api/admin/pages/p1', { method: 'GET', handler: () => page }),
    registerEndpoint('/api/pages/p1', {
      method: 'PATCH',
      handler: async (event) => {
        const body = await readBody<Fields>(event)
        const change = beforeWrite
        beforeWrite = null
        await change?.()
        const refused = refusal(event, body, page.updatedAt)
        if (refused !== null) return refused
        page = boundaryCast<Document>({ ...page, ...body, updatedAt: (page.updatedAt ?? 0) + 1 }, 'json')
        return page
      },
    }),
    registerEndpoint('/api/admin/pages/p1/working-copy', {
      method: 'GET',
      handler: (event) =>
        copy !== null && String(getQuery(event).base) === 'true' ? { ...view(), base: copy.base } : view(),
    }),
    registerEndpoint('/api/admin/pages/p1/working-copy', {
      method: 'PUT',
      handler: async (event) => {
        copy = { snapshot: await readBody<Fields>(event), updatedAt: (copy?.updatedAt ?? 10) + 1, base: page }
        return view()
      },
    }),
    registerEndpoint('/api/admin/pages/p1/working-copy/apply', {
      method: 'POST',
      handler: (event) => {
        const refused = refusal(event, copy?.snapshot ?? {}, copy?.updatedAt)
        if (refused !== null) return refused
        page = boundaryCast<Document>({ ...page, ...copy?.snapshot, updatedAt: (page.updatedAt ?? 0) + 1 }, 'json')
        copy = null
        return page
      },
    }),
  )
})
afterEach(() => {
  answerQuestion(false)
  cleanups
    .splice(0)
    .reverse()
    .forEach((clean) => clean())
  document.body.innerHTML = ''
  window.localStorage.clear()
})

const LINK = { type: 'external', url: '/a' }
const cardOf = (id: string, props: Fields = {}) => ({ id, type: 'card', props: { text: id, ...props } })
const button = (text: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('button')].find(
    (candidate) => candidate.textContent?.trim() === text,
  )
const dialogText = () =>
  [...document.querySelectorAll('[role="dialog"]')]
    .map((dialog) => dialog.textContent)
    .join(' ')
    .replaceAll('\u00a0', ' ')

async function open(values: Fields) {
  page = boundaryCast<Document>(
    { id: 'p1', name: 'One', status: 'draft', body: [], createdAt: 0, updatedAt: 1, ...values },
    'json',
  )
  const wrapper = await mountSuspended(CollectionEditor, {
    props: { collection: 'pages', id: 'p1' },
    attachTo: document.body,
  })
  cleanups.push(() => wrapper.unmount())
  await vi.waitFor(() => expect(wrapper.find('[data-field-key="name"]').exists()).toBe(true))
  const editor = boundaryCast<EditorExpose>(wrapper.vm, 'host')
  const settled = () => new Promise((resolve) => setTimeout(resolve, 60))
  async function answering<T>(write: () => Promise<T>, ...answers: boolean[]): Promise<T> {
    let done: { value: T } | undefined
    void write().then((value) => {
      done = { value }
    })
    await vi.waitFor(
      () => {
        const question = currentQuestion()?.question
        if (question) {
          const yes = answers.shift() ?? false
          const places = (question.warning ?? []).flatMap((part) =>
            typeof part === 'string'
              ? []
              : part.map(({ name = '', text = '' }) => `${name}${text}`.replaceAll('\u00a0', ' ')),
          )
          events.push(`${yes ? 'yes' : 'no'} to ${places.join(' ')}`)
          answerQuestion(yes)
        }
        expect(done).toBeDefined()
      },
      { interval: 2, timeout: 5000 },
    )
    await settled()
    if (done === undefined) throw new Error('not done')
    return done.value
  }
  return {
    wrapper,
    editor,
    settled,
    save: (...answers: boolean[]) => answering(() => editor.save(), ...answers),
    answering,
    type: async (key: string, value: string) => {
      await wrapper.get(`[data-field-key="${key}"] input`).setValue(value)
      await settled()
    },
    select: async (id: string | null) => {
      boundaryCast<BlockTreeCtx>(wrapper.findComponent(BlockTree).props('ctx'), 'host').ops.select(id)
      await settled()
    },
    above: () =>
      wrapper
        .findAll('.editor__limits')
        .map((notice) => notice.text())
        .join(' ')
        .replaceAll('\u00a0', ' '),
  }
}

describe('the number of stored parts a save agrees to delete', () => {
  it('goes along only after a yes when a loaded working copy does not hold what is stored', async () => {
    copy = {
      snapshot: { name: 'Copy', more: LINK },
      updatedAt: 30,
      base: { name: 'One', more: { ...LINK, icon: 'plus' } },
    }
    const { wrapper, settled, save, above } = await open({ more: { ...LINK, icon: 'plus' } })
    await wrapper.get('[data-test="working-copy-load"]').trigger('click')
    await settled()
    expect(above()).toContain(
      '1 stored value without a field is no longer in the form. It is removed when you save:More: Icon “plus”Fix: Bring them back with “Undo”',
    )

    expect(await save(false)).toBe(false)
    expect(events.filter((event) => event.startsWith('no'))).toEqual(['no to More: Icon “plus”.'])
    expect(events.filter((event) => /^sent \d/.test(event))).toEqual([])
    expect(page.more).toEqual({ ...LINK, icon: 'plus' })
    expect(above()).toContain('More: Icon “plus”')

    events = []
    expect(await save(true)).toBe(true)
    expect(events).toEqual(['yes to More: Icon “plus”.', 'sent 1'])
    expect(page.more).toEqual(LINK)
  })

  it('goes along only after a yes when the own version is chosen in a conflict, whose dialog shows the part', async () => {
    const { type, settled, editor, answering } = await open({ more: LINK })
    await type('more', '/mine')
    page = { ...page, more: { ...LINK, url: '/theirs', icon: 'plus' }, updatedAt: 2 }
    void editor.save()
    await vi.waitFor(() => expect(dialogText()).toContain('/theirs'))
    expect(dialogText()).toContain('Icon “plus”')
    events = []
    button(en['editor.conflictTakeMine'])?.click()
    await settled()
    const saved = () =>
      new Promise<boolean>((resolve) => {
        button(en['editor.conflictApply'])?.click()
        void vi
          .waitFor(() => expect(currentQuestion() === null && events.length > 0).toBe(true), { timeout: 3000 })
          .then(() => resolve(true))
      })
    await answering(saved, false)
    expect(events).toEqual(['no to More: Icon “plus”.'])
    expect(page.more).toEqual({ ...LINK, url: '/theirs', icon: 'plus' })
  })

  it('names every part again after a no to what another person stored meanwhile', async () => {
    const { select, type, save, above } = await open({ body: [cardOf('a', { subtitle: 'Late' }), cardOf('b')] })
    await select('a')
    await type('text', 'Gate')
    beforeWrite = () => {
      page = { ...page, body: [cardOf('a', { subtitle: 'Late' }), cardOf('b', { subtitle: 'Early' })], updatedAt: 2 }
    }
    expect(await save(true, false)).toBe(false)
    expect(events).toEqual([
      'yes to Card (position 1): Subtitle “Late”.',
      'sent 1',
      'no to Card (position 1): Subtitle “Late”. Card (position 2): Subtitle “Early”.',
    ])
    expect(above()).toContain('Card (position 1): Subtitle “Late”')
    expect(above()).toContain('Card (position 2): Subtitle “Early”')

    events = []
    expect(await save(true)).toBe(true)
    expect(events).toEqual([
      'yes to Card (position 1): Subtitle “Late”. Card (position 2): Subtitle “Early”.',
      'sent 2',
    ])
  })

  it('does not outlast the save for a version that is loaded while that one is on its way', async () => {
    const { type, save, editor, settled } = await open({
      more: { ...LINK, icon: 'plus' },
      body: [cardOf('a', { subtitle: 'Late' })],
    })
    await type('name', 'Two')
    beforeWrite = async () => {
      editor.loadSnapshot({ more: LINK, body: [cardOf('a', { text: 'Gate' })] })
      await settled()
    }
    expect(await save()).toBe(true)
    expect(events).toEqual(['sent without a number'])
    events = []
    expect(await save(false)).toBe(false)
    expect(events).toEqual(['no to More: Icon “plus”. Card (position 1): Subtitle “Late”.'])
  })

  it('is asked for anew by a save after one that was refused', async () => {
    const { select, type, save } = await open({ body: [cardOf('a', { subtitle: 'Late' })] })
    await select('a')
    await type('text', 'Gate')
    cleanups.push(
      registerEndpoint('/api/pages/p1', {
        method: 'PATCH',
        handler: (event) => {
          events.push('refused')
          setResponseStatus(event, 422)
          return { error: 'no', code: 'VALIDATION', details: { fields: [{ field: 'name', message: 'no' }] } }
        },
      }),
    )
    expect(await save(true)).toBe(false)
    expect(await save(true)).toBe(false)
    expect(events).toEqual([
      'yes to Card (position 1): Subtitle “Late”.',
      'refused',
      'yes to Card (position 1): Subtitle “Late”.',
      'refused',
    ])
  })
})
