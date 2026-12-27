import { mountSuspended } from '@nuxt/test-utils/runtime'
import type { VueWrapper } from '@vue/test-utils'
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import { en } from '#kestrel-admin/i18n/en'
import type { AdminSchema, BulkJob, BulkJobDetail, BulkJobFailure } from '#kestrel-admin/types/api'
import type { JobOrigin } from '../composables/useBulkJobs'
import BulkJobResult from './BulkJobResult.vue'

const { api } = vi.hoisted(() => ({
  api: vi.fn<(route: { path: string }, options?: { query?: { limit: number; offset: number } }) => Promise<unknown>>(),
}))
vi.mock('#kestrel-admin/composables/useAdminApi', () => ({ useAdminApi: () => api }))

const whole: BulkJob = {
  id: 'j1',
  action: 'restore',
  collection: 'pages',
  body: {},
  query: {},
  total: 24,
  done: 24,
  failed: 0,
  open: 0,
  retryable: 0,
  state: 'finished',
  expiresAt: 5,
}
type Gaps = NonNullable<BulkJobDetail['incomplete']>['items'][number]['_incomplete']
const gaps = (...locales: string[]): Gaps => ({
  gaps: (locales.length > 0 ? locales : ['en']).map((locale) => ({ locale, paths: ['/title'], total: 1 })),
  total: 1,
})
let incomplete: { id: string; documentId: string; _incomplete: Gaps }[] = []
let unoffered: { id: string; documentId: string; _unoffered: Gaps }[] = []
let undeclared: NonNullable<BulkJobDetail['undeclared']>['items'] = []
let failures: BulkJobFailure[] = []
let corrected: { id: string; documentId?: string; _corrected: { corrections: object[]; total: number } }[] = []
const removed = (path: string) => ({
  corrections: [{ path, changes: ['control-characters'], removed: ['U+0000'], locale: 'de' }],
  total: 1,
})

function served(
  over: Record<string, unknown> = {},
  verbs: Record<string, unknown> = { readAny: { method: 'GET', path: '/admin/pages/:id' } },
): void {
  const collections = [
    {
      name: 'pages',
      mode: 'multi',
      capabilities: verbs,
      fields: { title: { type: 'text' }, status: { type: 'enum', localized: true } },
      translatable: true,
      workflow: { field: 'status', live: 'published', draft: 'draft' },
      label: { plural: { en: 'Pages' } },
      ...over,
    },
  ]
  useState('kestrel-schema').value = {
    schema: boundaryCast<AdminSchema>(
      {
        locales: { all: ['en', 'de'], primary: 'en', prefixPrimary: false },
        collections,
        features: ['bulk'],
        capabilities: { readBulkJob: { method: 'GET', path: '/admin/bulk-jobs/:id' } },
      },
      'json',
    ),
    error: null,
    generation: 0,
  }
}

beforeEach(() => {
  incomplete = []
  unoffered = []
  undeclared = []
  failures = []
  corrected = []
  served()
  api.mockReset()
  api.mockImplementation(({ path }, options) => {
    const id = path.split('/').pop() ?? ''
    if (!path.startsWith('/admin/bulk-jobs/')) return Promise.resolve({ id, title: `Entry ${id}` })
    const { limit = 50, offset = 0 } = options?.query ?? {}
    const page = <T>(items: readonly T[]) => ({ items: items.slice(offset, offset + limit), total: items.length })
    return Promise.resolve({
      ...whole,
      failed: failures.length,
      failures: page(failures),
      left: page([]),
      corrected: page(corrected),
      ...(incomplete.length > 0 ? { incomplete: page(incomplete) } : {}),
      ...(unoffered.length > 0 ? { unoffered: page(unoffered) } : {}),
      ...(undeclared.length > 0 ? { undeclared: page(undeclared) } : {}),
    })
  })
})

async function show(job = whole, origin?: JobOrigin): Promise<VueWrapper> {
  const wrapper = await mountSuspended(BulkJobResult, {
    props: { job, verb: { kind: 'restore', to: 'Pages' }, ...(origin === undefined ? {} : { origin }) },
  })
  onTestFinished(() => wrapper.unmount())
  await vi.waitFor(() => expect(wrapper.emitted('loaded')?.at(-1)).toEqual([true]))
  return wrapper
}
const notices = (wrapper: VueWrapper) =>
  wrapper.findAll('.restore-notice').map((notice) => ({
    text: notice.text().replace(/\s+/g, ' '),
    links: notice.findAll('a').map((link) => link.attributes('href')),
  }))

describe('what the result of a job says about restored entries that need a look', () => {
  it('says how many have empty required fields and how many values that are gone, each with the entries as links and the fix', async () => {
    incomplete = ['a', 'b'].map((id) => ({ id: `t-${id}`, documentId: id, _incomplete: gaps() }))
    unoffered = [{ id: 't-c', documentId: 'c', _unoffered: gaps('de') }]
    const wrapper = await show()

    await vi.waitFor(() => expect(wrapper.text()).toContain('Entry c'))
    const [empty, gone] = notices(wrapper)
    expect(empty?.text).toBe(
      `2 entries came back as drafts: required fields are empty.Pages · Entry a Languages: ENPages · Entry b Languages: ENFix: ${en['trash.restoredGaps.publishFix']}`,
    )
    expect(empty?.links).toEqual(['/admin/pages/a?locale=en', '/admin/pages/b?locale=en'])
    expect(gone?.text).toBe(
      `1 restored entry holds values that are no longer available.Pages · Entry c Languages: DEFix: ${en['trash.unoffered.fix']}`,
    )
    expect(gone?.links).toEqual(['/admin/pages/c?locale=de'])
    expect(wrapper.findAll('h3').map((heading) => heading.text())).toEqual(['24 entries in “Pages” restored'])
    expect(wrapper.text().match(/restored/g)).toHaveLength(2)
    expect(wrapper.text()).not.toMatch(/\/title|t-a/)
  })

  it('says how many hold something without a field, and that files used only there can be deleted', async () => {
    undeclared = [
      {
        id: 't-a',
        documentId: 'a',
        _undeclared: {
          places: [
            { locale: 'de', path: '/body/0/props/old', kind: 'member', name: 'old' },
            { locale: 'de', path: '/body/1', kind: 'type', name: 'banner' },
          ],
          total: 2,
        },
      },
    ]
    const wrapper = await show()
    await vi.waitFor(() => expect(notices(wrapper)[0]?.text).toContain('Entry a'))
    expect(notices(wrapper)[0]).toEqual({
      text: `${en['trash.problems.undeclaredEntry']}Pages · Entry a Languages: DEFix: ${en['trash.undeclared.fix']}`,
      links: ['/admin/pages/a?locale=de'],
    })
  })

  it('counts an entry with gaps in two languages once', async () => {
    incomplete = [{ id: 't-a', documentId: 'a', _incomplete: gaps('en', 'de') }]
    const wrapper = await show()
    await vi.waitFor(() => expect(notices(wrapper)[0]?.text).toContain('Entry a'))
    expect(notices(wrapper)[0]?.text).toContain(en['trash.problems.emptyDraft'])
    expect(notices(wrapper)[0]?.links).toHaveLength(1)
  })

  it('reads all of them, also behind the first page, and opens the rest of a long list', async () => {
    incomplete = Array.from({ length: 120 }, (_, i) => ({
      id: `t${i}`,
      documentId: `d${String(i).padStart(3, '0')}`,
      _incomplete: gaps(),
    }))
    const wrapper = await show()
    expect(notices(wrapper)[0]?.text).toContain('120 entries came back as drafts: required fields are empty.')
    expect(wrapper.get('.restore-notice summary').text()).toBe(en['refs.referencedByMore'].replace('{n}', '115'))
    expect(
      api.mock.calls
        .filter(([{ path }]) => path === '/admin/bulk-jobs/j1')
        .map(([, options]) => options?.query?.offset),
    ).toEqual([0, 50, 100])
  })

  it('stands below the entries that did not come back, both under a heading and in the same size', async () => {
    incomplete = [{ id: 't-a', documentId: 'a', _incomplete: gaps() }]
    failures = [
      {
        id: 'x',
        code: 'CONFLICT',
        message: 'raw',
        step: 'content.requireRestorable:pages',
        retryable: false,
        details: { reason: 'path', path: '/x' },
      },
    ]
    const wrapper = await show({ ...whole, done: 23, failed: 1 })
    await vi.waitFor(() => expect(wrapper.find('.bulk-result').exists()).toBe(true))
    expect(wrapper.findAll('h3').map((heading) => heading.text())).toEqual([
      en['list.publishRefusedHeading'],
      '23 entries in “Pages” restored',
    ])
    const text = wrapper.text()
    const order = [en['trash.refusal.path'].replace('{path}', '/x'), '23 entries', en['trash.problems.emptyDraft']].map(
      (part) => text.indexOf(part),
    )
    expect(order).not.toContain(-1)
    expect(order).toEqual([...order].sort((a, b) => a - b))
    expect(wrapper.findAll('.ui-note-line').map((line) => line.classes('ui-note-line--sm'))).toEqual([true, true])
  })

  const origin: JobOrigin = { names: { 't-a': 'Harbour', 't-b': 'Market' }, documents: { 't-a': 'a', 't-b': 'b' } }

  it('says what was corrected in the form of the other notes, once for entries it reads alike for, and links them', async () => {
    incomplete = [{ id: 't-a', documentId: 'a', _incomplete: gaps() }]
    corrected = ['a', 'b'].map((id) => ({ id: `t-${id}`, documentId: id, _corrected: removed('/title') }))
    const wrapper = await show(whole, origin)
    await vi.waitFor(() => expect(wrapper.text()).toContain('Entry b'))
    expect(notices(wrapper)[1]).toEqual({
      text: `${en['corrections.restoreLead']}Title (DE, 2 entries): Removed null character, which cannot be stored.Pages · Entry a Languages: DEPages · Entry b Languages: DE`,
      links: ['/admin/pages/a?locale=de', '/admin/pages/b?locale=de'],
    })
    expect(
      wrapper
        .findAll('.restore-notice')
        .map((line) => [line.attributes('data-tone'), line.classes('ui-note-line--sm')]),
    ).toEqual([
      ['warning', true],
      ['info', true],
    ])
    expect(wrapper.find('.ui-alert').exists()).toBe(false)
  })

  it('links the corrected entries of a page that was loaded again, by the documents the job names', async () => {
    corrected = ['a', 'b'].map((id) => ({ id: `t-${id}`, documentId: id, _corrected: removed('/title') }))
    const wrapper = await show()
    await vi.waitFor(() => expect(wrapper.text()).toContain('Entry b'))
    expect(notices(wrapper)[0]?.links).toEqual(['/admin/pages/a?locale=de', '/admin/pages/b?locale=de'])
  })

  it('links a corrected entry by its own id where the job names no other document', async () => {
    corrected = [{ id: 'a', _corrected: removed('/title') }]
    const wrapper = await show()
    await vi.waitFor(() => expect(wrapper.text()).toContain('Entry a'))
    expect(notices(wrapper)[0]?.links).toEqual(['/admin/pages/a?locale=de'])
  })

  it('names the entry of each correction where they differ', async () => {
    corrected = [
      { id: 't-a', documentId: 'a', _corrected: removed('/title') },
      { id: 't-b', documentId: 'b', _corrected: removed('/status') },
    ]
    const wrapper = await show(whole, origin)
    await vi.waitFor(() => expect(wrapper.text()).toContain('Entry b'))
    expect(notices(wrapper)[0]?.text).toContain(
      'Harbour › Title (DE): Removed null character, which cannot be stored.Market › Status (DE): Removed null character, which cannot be stored.',
    )
    expect(notices(wrapper)[0]?.links).toHaveLength(2)
    expect(wrapper.findAll('h3').map((heading) => heading.text())).toEqual(['24 entries in “Pages” restored'])
  })

  it('says how many entries a list holds below its visible part', async () => {
    const top = vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('ui-reference-list__item')
        ? 100 * [...(this.parentElement?.children ?? [])].indexOf(this)
        : 0
    })
    const height = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(300)
    onTestFinished(() => {
      top.mockRestore()
      height.mockRestore()
    })
    incomplete = Array.from({ length: 5 }, (_, i) => ({ id: `t${i}`, documentId: `d${i}`, _incomplete: gaps() }))
    const wrapper = await show()
    await vi.waitFor(() =>
      expect(wrapper.get('.restore-notice [aria-hidden="true"]:not(svg)').text()).toBe(
        en['list.publishMore'].replace('{n}', '1'),
      ),
    )
    expect(notices(wrapper)[0]?.text).toContain(`Fix: ${en['trash.restoredGaps.publishFix']}`)
  })

  it('gives entries that can be tried again a heading too where notes follow', async () => {
    incomplete = [{ id: 't-a', documentId: 'a', _incomplete: gaps() }]
    failures = [{ id: 'x', code: 'TRANSIENT', message: 'raw', step: 'content.createWithId:pages', retryable: true }]
    const wrapper = await show({ ...whole, done: 23, failed: 1, retryable: 1 })
    await vi.waitFor(() =>
      expect(wrapper.findAll('h3').map((heading) => heading.text())).toEqual([
        en['bulkJob.heading.retry'],
        '23 entries in “Pages” restored',
      ]),
    )
  })

  it.each([
    ['without a workflow', { workflow: undefined }],
    [
      'whose languages share the status, where a translation comes back as it was',
      { fields: { title: { type: 'text' }, status: { type: 'enum' } } },
    ],
  ])('does not say that entries came back as drafts in a collection %s', async (_of, over) => {
    served(over)
    incomplete = [{ id: 't-a', documentId: 'a', _incomplete: gaps() }]
    expect(notices(await show())[0]?.text).toContain(en['trash.problems.empty'])
  })

  it.each([
    ['a collection without a workflow', { workflow: undefined }],
    [
      'an account that may not publish',
      { transitions: [{ name: 'publish', from: ['draft'], to: 'published', comment: 'none' }] },
    ],
  ])('does not ask to publish in %s', async (_of, over) => {
    served(over)
    incomplete = [{ id: 't-a', documentId: 'a', _incomplete: gaps() }]
    const wrapper = await show()
    expect(notices(wrapper)[0]?.text).toContain(`Fix: ${en['reason.content.incomplete.fix']}`)
  })

  it('names no entry the account may not read, and still says how many', async () => {
    served({}, {})
    incomplete = [{ id: 't-a', documentId: 'a', _incomplete: gaps() }]
    const wrapper = await show()
    expect(notices(wrapper)).toEqual([
      { text: `${en['trash.problems.emptyDraft']}Fix: ${en['trash.restoredGaps.publishFix']}`, links: [] },
    ])
  })

  it('says nothing about them while the job is under way', async () => {
    incomplete = [{ id: 't-a', documentId: 'a', _incomplete: gaps() }]
    const running = { ...whole, state: 'running', done: 3, open: 21, expiresAt: undefined }
    const answer = api.getMockImplementation()
    api.mockImplementation(async (route, options) => ({
      ...boundaryCast<object>(await answer?.(route, options), 'host'),
      ...running,
    }))
    expect(notices(await show(running))).toEqual([])
  })
})
