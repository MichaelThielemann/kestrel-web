import { mountSuspended } from '@nuxt/test-utils/runtime'
import type { VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import { en } from '#kestrel-admin/i18n/en'
import type { AdminSchema, BulkJob, BulkJobFailure, CollectionTrashItem } from '#kestrel-admin/types/api'
import type { JobOrigin } from '../composables/useBulkJobs'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import BulkJobResult from './BulkJobResult.vue'

const { api } = vi.hoisted(() => ({
  api: vi.fn<(route: { path: string }, options?: { query?: Record<string, unknown> }) => Promise<unknown>>(),
}))
vi.mock('#kestrel-admin/composables/useAdminApi', () => ({ useAdminApi: () => api }))

const failure = (id: string, over: Partial<BulkJobFailure> = {}): BulkJobFailure => ({
  id,
  code: 'CONFLICT',
  message: 'content/default: raw text',
  step: 'content.requireRestorable:pages',
  retryable: false,
  ...over,
})
const restored: BulkJob = {
  id: 'j1',
  action: 'restore',
  collection: 'pages',
  body: {},
  query: {},
  total: 24,
  done: 20,
  failed: 4,
  open: 0,
  retryable: 1,
  state: 'finished',
  expiresAt: 5,
}
const item = (id: string, title: string, over: Partial<CollectionTrashItem> = {}): CollectionTrashItem =>
  boundaryCast<CollectionTrashItem>(
    {
      id,
      type: 'pages',
      documentId: `d-${id}`,
      kind: 'document',
      locale: 'en',
      fields: { title },
      deletedAt: 1,
      deletedBy: null,
      expiresAt: 2,
      translations: [],
      ...over,
    },
    'json',
  )
let trash: CollectionTrashItem[] = []
let failures: BulkJobFailure[] = []
let left: string[] = []

function schemaWith(fields: Record<string, object>): void {
  const verbs = {
    trash: { method: 'GET', path: '/admin/pages/trash', maxLimit: 100 },
    readAny: { method: 'GET', path: '/admin/pages/:id' },
  }
  const collections = [
    {
      name: 'pages',
      mode: 'multi',
      capabilities: verbs,
      fields: { title: { type: 'text' }, ...fields },
      label: { plural: { en: 'Pages' } },
    },
  ]
  useState('kestrel-schema').value = {
    schema: boundaryCast<AdminSchema>(
      {
        locales: { all: ['en', 'de'], primary: 'en', prefixPrimary: false },
        collections,
        features: ['bulk'],
        capabilities: {
          listBulkJobs: { method: 'GET', path: '/admin/bulk-jobs' },
          readBulkJob: { method: 'GET', path: '/admin/bulk-jobs/:id' },
        },
      },
      'json',
    ),
    error: null,
    generation: 0,
  }
}

beforeEach(() => {
  trash = [item('harbour', 'Harbour'), item('market', 'Market')]
  failures = []
  left = []
  schemaWith({})
  api.mockReset()
  api.mockImplementation(({ path }, options) => {
    if (path.startsWith('/admin/bulk-jobs/'))
      return Promise.resolve({
        ...restored,
        failures: { items: failures, total: failures.length },
        left: { items: left, total: left.length },
      })
    if (path === '/admin/pages/trash') {
      const from = Number(options?.query?.offset ?? 0)
      return Promise.resolve({ items: trash.slice(from, from + 1), total: trash.length, recordsActor: false })
    }
    return Promise.resolve({ id: path.split('/').pop(), title: `Entry ${path.split('/').pop() ?? ''}` })
  })
})
let unmount = () => {}
afterEach(() => unmount())

async function show(origin?: JobOrigin): Promise<VueWrapper> {
  const wrapper = await mountSuspended(BulkJobResult, {
    props: { job: restored, verb: { kind: 'restore', to: 'Pages' }, ...(origin === undefined ? {} : { origin }) },
  })
  unmount = () => wrapper.unmount()
  await vi.waitFor(() => expect(wrapper.find('.bulk-result').exists()).toBe(true))
  return wrapper
}
const links = (wrapper: VueWrapper) =>
  wrapper.findAll('.bulk-result a').map((link) => [link.text(), link.attributes('href')])
const headings = (wrapper: VueWrapper) => wrapper.findAll('h3').map((heading) => heading.text())
const tones = (wrapper: VueWrapper) =>
  wrapper
    .findAll('.ui-note-line')
    .map((line) => ['error', 'warning'].find((tone) => line.classes(`ui-note-line--${tone}`)))
const textOf = (wrapper: VueWrapper) => wrapper.text().replace(/\s+/g, ' ')
const inOrder = (wrapper: VueWrapper, texts: string[]) => {
  const text = textOf(wrapper)
  return [...texts].sort((a, b) => text.indexOf(a) - text.indexOf(b)).filter((part) => text.includes(part))
}

describe('the result of a restore job', () => {
  it('names a taken address with cause and fix, leads to the entry that holds it and to the trash', async () => {
    failures = [failure('market', { details: { reason: 'path', path: '/market', holderId: 'd9' } })]
    const wrapper = await show()
    await vi.waitFor(() =>
      expect(links(wrapper)).toEqual([
        ['Market', '/admin/pages?trash=1'],
        ['Pages · Entry d9 Languages: EN', '/admin/pages/d9?locale=en'],
      ]),
    )
    expect(headings(wrapper)).toEqual([en['list.publishRefusedHeading']])
    const said = [
      en['trash.refusal.path'].replace('{path}', '/market'),
      en['trash.refusal.holderLabel'],
      'Pages · Entry d9',
      en['trash.refusal.path.fix'],
    ]
    expect(inOrder(wrapper, said)).toEqual(said)
    expect(textOf(wrapper)).not.toMatch(/raw text|CONFLICT/)
  })

  it('names the field of a value that is taken, and leads to the entry that has it', async () => {
    schemaWith({ code: { type: 'text', unique: true, label: { en: 'Short code' } } })
    failures = [failure('market', { details: { reason: 'unique', existingId: 'd9' } })]
    const wrapper = await show()
    await vi.waitFor(() =>
      expect(links(wrapper)).toEqual([
        ['Market', '/admin/pages?trash=1'],
        ['Pages · Entry d9', '/admin/pages/d9'],
      ]),
    )
    expect(textOf(wrapper)).toContain(en['trash.refusal.uniqueField'].replace('{field}', 'Short code'))
    expect(textOf(wrapper)).toContain(en['trash.refusal.uniqueField.fix'].replace('{field}', 'Short code'))
    expect(textOf(wrapper)).toContain(en['trash.refusal.valueHolderLabel'])
    expect(textOf(wrapper)).not.toContain(en['trash.refusal.holderLabel'])
  })

  it('sets a restored entry apart whose translations stayed, each with its language, cause and fix', async () => {
    failures = [
      failure('harbour', {
        written: true,
        step: undefined,
        details: { reason: 'translations-failed' },
        translations: [
          {
            id: 'harbour-de',
            locale: 'de',
            code: 'CONFLICT',
            message: 'raw text',
            retryable: false,
            details: { reason: 'translation-exists' },
          },
          {
            id: 'harbour-fr',
            locale: 'fr',
            code: 'CONFLICT',
            message: 'raw text',
            step: 'content.requireRestorable:pages',
            retryable: false,
            details: { reason: 'path', path: '/fr/port' },
          },
        ],
      }),
    ]
    const wrapper = await show({ names: { harbour: 'Harbour' }, documents: { harbour: 'd-harbour' } })
    expect(headings(wrapper)).toEqual([en['bulkJob.heading.restored']])
    expect(tones(wrapper)).toEqual(['warning', 'warning', 'warning'])
    expect(links(wrapper)).toEqual([['Harbour', '/admin/pages/d-harbour']])
    const text = textOf(wrapper)
    expect(text).toContain(en['trash.keptReasons'])
    expect(text).toContain(`DE: ${en['reason.bulkEntry.translation-exists']}`)
    expect(text).toContain(en['reason.bulkEntry.translation-exists.fix'])
    expect(text).toContain(`FR: ${en['trash.refusal.path'].replace('{path}', '/fr/port')}`)
    expect(text).toContain(en['trash.refusal.path.fix'])
    expect(text).not.toContain(en['reason.bulkEntry.translations-failed.fix'])
    expect(text).not.toContain(en['bulkJob.heading.written'])
  })

  it('names the entry in the way of a translation that stayed before what to do', async () => {
    failures = [
      failure('harbour', {
        written: true,
        step: undefined,
        details: { reason: 'translations-failed' },
        translations: [
          {
            id: 'harbour-fr',
            locale: 'fr',
            code: 'CONFLICT',
            message: 'raw text',
            step: 'content.requireRestorable:pages',
            retryable: false,
            details: { reason: 'path', path: '/fr/port', holderId: 'd9' },
          },
        ],
      }),
    ]
    const wrapper = await show({ names: { harbour: 'Harbour' }, documents: { harbour: 'd-harbour' } })
    await vi.waitFor(() =>
      expect(links(wrapper)).toEqual([
        ['Harbour', '/admin/pages/d-harbour'],
        ['Pages · Entry d9 Languages: FR', '/admin/pages/d9'],
      ]),
    )
    const said = [
      en['trash.refusal.path'].replace('{path}', '/fr/port'),
      en['trash.refusal.holderLabel'],
      'Pages · Entry d9',
      en['trash.refusal.path.fix'],
    ]
    expect(inOrder(wrapper, said)).toEqual(said)
  })

  it('leads to the entry in the way of a translation also where the answer lists it with its address', async () => {
    failures = [
      failure('harbour', {
        written: true,
        step: undefined,
        details: { reason: 'translations-failed' },
        translations: [
          {
            id: 'harbour-fr',
            locale: 'fr',
            code: 'CONFLICT',
            message: 'raw text',
            step: 'site.indexPath:pages',
            retryable: false,
            details: {
              fields: [{ field: 'slug', message: 'raw text', reason: 'taken', path: '/fr/port', locale: 'fr' }],
              conflicts: [{ path: '/fr/port', locale: 'fr', type: 'pages', id: 'd9', label: 'Port' }],
            },
          },
        ],
      }),
    ]
    const wrapper = await show({ names: { harbour: 'Harbour' }, documents: { harbour: 'd-harbour' } })
    await vi.waitFor(() =>
      expect(links(wrapper).map(([, href]) => href)).toEqual([
        '/admin/pages/d-harbour',
        expect.stringMatching(/^\/admin\/pages\/d9/),
      ]),
    )
    const said = [
      `FR: ${en['trash.refusal.path'].replace('{path}', '/fr/port')}`,
      en['trash.refusal.holderLabel'],
      en['trash.refusal.path.fix'],
    ]
    expect(inOrder(wrapper, said)).toEqual(said)
  })

  it('finds a restored entry again through the translation that stayed, after the page was loaded again', async () => {
    trash = [item('harbour-de', 'Hafen', { kind: 'translation', locale: 'de', documentId: 'd-harbour' })]
    failures = [
      failure('harbour', {
        written: true,
        step: undefined,
        details: { reason: 'translations-failed' },
        translations: [
          {
            id: 'harbour-de',
            locale: 'de',
            code: 'CONFLICT',
            message: 'raw text',
            retryable: false,
            details: { reason: 'translation-exists' },
          },
        ],
      }),
    ]
    const wrapper = await show()
    await vi.waitFor(() => expect(links(wrapper)).toEqual([['Entry d-harbour', '/admin/pages/d-harbour']]))
  })

  it('says of a restored entry that only a step after it failed', async () => {
    failures = [failure('harbour', { written: true, code: 'INTERNAL', step: 'events.emit:page.created' })]
    const wrapper = await show({ names: { harbour: 'Harbour' }, documents: { harbour: 'd-harbour' } })
    const text = textOf(wrapper)
    expect(tones(wrapper)).toEqual(['error'])
    expect(text).toContain(en['trash.restoredWritten'])
    expect(text).toContain(en['trash.restoredWritten.fix'])
  })

  it('names the entries of an undone delete, which go by the document', async () => {
    failures = [failure('d-market', { details: { reason: 'unique' } })]
    left = ['d-harbour']
    const wrapper = await show()
    await vi.waitFor(() =>
      expect(links(wrapper)).toEqual([
        ['Market', '/admin/pages?trash=1'],
        ['Harbour', '/admin/pages?trash=1'],
      ]),
    )
    expect(textOf(wrapper)).toContain(en['trash.refusal.unique.fix'])
  })

  it('has no link for an entry that left the trash meanwhile', async () => {
    failures = [failure('vanished', { code: 'NOT_FOUND', step: 'content.loadTrash:pages' })]
    const wrapper = await show()
    await vi.waitFor(() => expect(textOf(wrapper)).toContain(en['bulkJob.deletedEntry']))
    expect(links(wrapper)).toEqual([])
    expect(textOf(wrapper)).toContain(en['trash.refusal.left'])
    expect(textOf(wrapper)).toContain(en['trash.refusal.left.fix'])
    expect(textOf(wrapper)).not.toContain('vanished')
  })
})

it('names what the restore corrected, with the entry, the field and the language', async () => {
  failures = [failure('market', { details: { reason: 'path', path: '/market' } })]
  const own = api.getMockImplementation()!
  api.mockImplementation(async (route, options) => {
    const answer = await own(route, options)
    if (!route.path.startsWith('/admin/bulk-jobs/')) return answer
    const _corrected = {
      corrections: [{ path: '/title', changes: ['control-characters'], removed: ['U+0000'], locale: 'de' }],
      total: 1,
    }
    return {
      ...boundaryCast<object>(answer, 'json'),
      corrected: { items: [{ id: 't-harbour', documentId: 'harbour', _corrected }], total: 1 },
    }
  })
  const wrapper = await show({ names: { 't-harbour': 'Harbour' }, documents: {} })
  const notice = wrapper.get('.restore-notice')
  expect(notice.classes()).toEqual(expect.arrayContaining(['ui-note-line--info', 'ui-note-line--sm']))
  expect(headings(wrapper)).toEqual([en['list.publishRefusedHeading'], '20 entries in “Pages” restored'])
  expect(notice.text()).toContain(en['corrections.restoreLead'])
  expect(notice.text()).toContain('Title (DE): Removed null character, which cannot be stored.')
  await vi.waitFor(() =>
    expect(wrapper.findAll('.restore-notice a').map((link) => link.attributes('href'))).toEqual([
      '/admin/pages/harbour?locale=de',
    ]),
  )
})

describe('what a restore job left in the trash', () => {
  const until = Date.UTC(2031, 0, 15, 12)
  const german = () =>
    item('harbour-de', 'Hafen', { kind: 'translation', locale: 'de', documentId: 'd-harbour', expiresAt: until })

  beforeEach(() => {
    trash = [german(), item('other-de', 'Andere', { kind: 'translation', locale: 'de', documentId: 'd-other' })]
    const schema = useState<{ schema: AdminSchema }>('kestrel-schema').value.schema
    Object.assign(schema.capabilities, {
      listMediaTrash: { method: 'GET', path: '/media/trash' },
      restoreMedia: { method: 'POST', path: '/media/trash/restore' },
      mediaReferrersMany: { method: 'GET', path: '/media/referrers' },
    })
    Object.assign(schema.collections[0]!.capabilities, {
      restoreFromTrash: { method: 'POST', path: '/admin/pages/trash/:id/restore' },
      restoreTranslationFromTrash: { method: 'POST', path: '/admin/pages/trash/:id/restore-translation' },
    })
    api.mockImplementation(({ path }) => {
      if (path.startsWith('/admin/bulk-jobs/'))
        return Promise.resolve({
          ...restored,
          failed: 0,
          done: 1,
          total: 1,
          failures: { items: [], total: 0 },
          left: { items: [], total: 0 },
          restored: { items: [{ id: 'harbour', documentId: 'd-harbour' }], total: 1 },
        })
      if (path === '/admin/pages/trash')
        return Promise.resolve({ items: trash, total: trash.length, recordsActor: false })
      if (path === '/media/trash')
        return Promise.resolve({
          items: [
            { id: 'm1', filename: 'team.jpg', expiresAt: until },
            { id: 'm2', filename: 'unused.jpg', expiresAt: until },
          ],
          total: 2,
        })
      if (path === '/media/referrers')
        return Promise.resolve({
          referrers: {
            m1: [{ type: 'pages', id: 'd-harbour', fields: ['cover'], via: 'field', locales: [] }],
            m2: [{ type: 'pages', id: 'd-other', fields: ['cover'], via: 'field', locales: [] }],
          },
          total: { m1: 1, m2: 1 },
          hidden: {},
        })
      return Promise.resolve({})
    })
  })

  it('names the languages and the used files of the restored entries with their date, and offers them', async () => {
    const wrapper = await mountSuspended(BulkJobResult, {
      props: {
        job: { ...restored, failed: 0, done: 1, total: 1 },
        verb: { kind: 'restore', to: 'Pages' },
        origin: { names: { harbour: 'Harbour' }, documents: { harbour: 'd-harbour' } },
      },
    })
    unmount = () => wrapper.unmount()

    await vi.waitFor(() => expect(wrapper.find('[data-test="trash-more-translations"]').exists()).toBe(true))
    const translations = wrapper.find('[data-test="trash-more-translations"]').text()
    expect(translations).toContain('Harbour (German)')
    expect(translations).toContain('2031')
    expect(translations).not.toContain('Andere')
    const files = wrapper.find('[data-test="trash-more-files"]').text()
    expect(files).toContain('team.jpg')
    expect(files).not.toContain('unused.jpg')
    expect(offered(wrapper)).toMatchObject({ busy: false })
  })

  const mount = async (over: Partial<BulkJob> = {}, origin?: JobOrigin) => {
    const wrapper = await mountSuspended(BulkJobResult, {
      props: {
        job: { ...restored, failed: 0, done: 1, total: 1, ...over },
        verb: { kind: 'restore', to: 'Pages' },
        ...(origin === undefined ? {} : { origin }),
      },
      attachTo: document.body,
    })
    unmount = () => wrapper.unmount()
    return wrapper
  }
  const offered = (wrapper: VueWrapper) =>
    wrapper.emitted<[{ busy: boolean; run: () => void } | null]>('offer')?.at(-1)?.[0] ?? null
  const failing = (path: string) => {
    const answering = api.getMockImplementation()!
    const broken = { on: true }
    api.mockImplementation((route, options) =>
      broken.on && route.path === path
        ? Promise.reject(new ApiError(500, 'broken', 'INTERNAL'))
        : answering(route, options),
    )
    return broken
  }

  it.each([['/admin/pages/trash'], ['/media/referrers']])(
    'says that the trash could not be checked where %s fails, and reads it again',
    async (path) => {
      const broken = failing(path)
      const wrapper = await mount()
      await vi.waitFor(() =>
        expect(wrapper.find('[data-test="trash-left-unread"]').text()).toContain(en['trash.more.unread']),
      )
      expect(offered(wrapper)).toBeNull()
      broken.on = false
      await wrapper.find('[data-test="trash-left-unread"] button').trigger('click')
      await vi.waitFor(() => expect(wrapper.find('[data-test="trash-more-translations"]').exists()).toBe(true))
      expect(wrapper.find('[data-test="trash-left-unread"]').exists()).toBe(false)
    },
  )

  it('says of a trash too long to be read whole that not all of it was checked, and leads there', async () => {
    trash = Array.from({ length: 1001 }, (_, n) => item(`row-${n}`, `Row ${n}`))
    const wrapper = await mount()
    await vi.waitFor(() => expect(wrapper.find('[data-test="trash-left-partial"]').exists()).toBe(true))
    expect(wrapper.find('[data-test="trash-left-partial"] a').attributes('href')).toBe('/admin/pages?trash=1')
  })

  it('offers what is left also where every entry of the job failed behind its document', async () => {
    const wrapper = await mount({ done: 0 })
    await vi.waitFor(() => expect(offered(wrapper)).not.toBeNull())
  })

  const paged = () => {
    const answering = api.getMockImplementation()!
    api.mockImplementation((route, options) => {
      if (route.path === '/media/trash') return Promise.resolve({ items: [], total: 0 })
      if (route.path !== '/admin/pages/trash') return answering(route, options)
      const from = Number(options?.query?.offset ?? 0)
      return Promise.resolve({
        items: trash.slice(from, from + Number(options?.query?.limit ?? 25)),
        total: trash.length,
        recordsActor: false,
      })
    })
  }

  it('reads the trash again where the offered language is gone by the time it is restored', async () => {
    trash = [...Array.from({ length: 30 }, (_, n) => item(`row-${n}`, `Row ${n}`)), german()]
    paged()
    const wrapper = await mount()
    await vi.waitFor(() => expect(offered(wrapper)).not.toBeNull())
    trash = []
    offered(wrapper)?.run()
    await vi.waitFor(() => expect(wrapper.find('[data-test="trash-more-translations"]').exists()).toBe(false))
    expect(offered(wrapper)).toBeNull()
  })

  it('reads the trash again where the restore of the offered language was refused and the report is closed', async () => {
    paged()
    const answering = api.getMockImplementation()!
    api.mockImplementation((route, options) => {
      if (route.path.endsWith('/restore-translation'))
        return Promise.reject(
          new ApiError(409, 'confirm', 'CONFLICT', false, undefined, undefined, { reason: 'confirm' }),
        )
      if (route.path === '/admin/pages/d-harbour')
        return Promise.resolve({ id: 'd-harbour', updatedAt: 3, title: 'Harbour' })
      return answering(route, options)
    })
    const wrapper = await mount()
    await vi.waitFor(() => expect(offered(wrapper)).not.toBeNull())
    offered(wrapper)?.run()
    const question = () =>
      Array.from(document.body.querySelectorAll<HTMLButtonElement>('.ui-dialog__content button')).find(
        (found) => found.textContent?.trim() === en['common.close'],
      )
    await new Promise((r) => setTimeout(r, 1000))
    const reads = () =>
      api.mock.calls.filter(
        ([route]) =>
          route.path === '/admin/bulk-jobs/j1' || route.path === '/media/referrers' || route.path === '/media/trash',
      ).length
    const before = reads()
    question()?.click()
    await vi.waitFor(() => expect(reads()).toBeGreaterThan(before))
  })

  it('does not offer a language that a failure beyond the first page names', async () => {
    const answering = api.getMockImplementation()!
    const many = Array.from({ length: 60 }, (_, n) =>
      failure(n === 55 ? 'harbour-de' : `gone-${n}`, { code: 'NOT_FOUND' }),
    )
    api.mockImplementation((route, options) => {
      if (!route.path.startsWith('/admin/bulk-jobs/')) return answering(route, options)
      const from = Number(options?.query?.offset ?? 0)
      const limit = Number(options?.query?.limit ?? 50)
      return Promise.resolve({
        ...restored,
        failures: { items: many.slice(from, from + limit), total: many.length },
        left: { items: [], total: 0 },
        restored: { items: [{ id: 'harbour', documentId: 'd-harbour' }], total: 1 },
      })
    })
    const wrapper = await mount({ failed: 60 })
    await vi.waitFor(() => expect(wrapper.find('[data-test="trash-more-files"]').exists()).toBe(true))
    expect(wrapper.find('[data-test="trash-more-translations"]').exists()).toBe(false)
  })
})
