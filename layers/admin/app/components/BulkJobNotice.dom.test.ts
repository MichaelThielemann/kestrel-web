import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import { en } from '#kestrel-admin/i18n/en'
import type { AdminSchema, BulkJob, BulkJobDetail, BulkJobFailure } from '#kestrel-admin/types/api'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import { clearBulkJobs, useBulkJobs } from '../composables/useBulkJobs'
import { useSchema } from '../composables/useSchema'
import { useToast } from '../composables/useToast'
import { replyToQuestion } from '../utils/__fixtures__/answer-question'
import { messageOf } from '../utils/display-text'
import BulkJobNotice from './BulkJobNotice.vue'

const { api, collections } = vi.hoisted(() => ({
  api: vi.fn<(route: { path: string }, options?: unknown) => Promise<unknown>>(),
  collections: [
    {
      name: 'pages',
      kind: 'multi',
      capabilities: {},
      fields: { title: { type: 'text' } },
      label: { plural: { en: 'Pages' } },
    },
  ],
}))

vi.mock('#kestrel-admin/composables/useAdminApi', () => ({ useAdminApi: () => api }))
vi.mock('#kestrel-admin/composables/useCapabilities', () => ({
  useCapabilities: () => ({
    has: () => true,
    hasVerb: () => true,
    maxLimit: () => undefined,
    verbMaxLimit: () => undefined,
    route: (name: string, params?: { id: string }) => ({ method: 'GET', path: params ? `${name}/${params.id}` : name }),
    verbRoute: (collection: string, verb: string, params?: { id: string }) => ({
      method: 'GET',
      path: `${collection}/${verb}/${params?.id ?? ''}`,
    }),
  }),
}))

const job = (over: Partial<BulkJob> = {}): BulkJob => ({
  id: 'j1',
  action: 'publish',
  collection: 'pages',
  body: {},
  query: {},
  total: 200,
  done: 78,
  failed: 0,
  open: 122,
  retryable: 0,
  state: 'running',
  ...over,
})
const failure = (id: string, over: Partial<BulkJobFailure> = {}): BulkJobFailure => ({
  id,
  code: 'CONFLICT',
  message: 'content/default: raw text',
  retryable: false,
  step: 'content.expect:pages',
  details: { reason: 'stale', updatedAt: 9 },
  ...over,
})

const server: {
  jobs: BulkJob[] | ApiError
  failures: BulkJobFailure[]
  left: string[]
  restored: { id: string; documentId: string }[]
  trash: object[]
} = { jobs: [], failures: [], left: [], restored: [], trash: [] }
const countsFailures = (options: unknown) =>
  boundaryCast<{ query?: { limit?: number } } | undefined>(options, 'host')?.query?.limit === 100
const jobPaths = (calls: typeof api.mock.calls) =>
  calls.map(([route]) => route.path).filter((path) => !path.startsWith('pages/') && path !== 'listBulkJobs')
const sent = () => jobPaths(api.mock.calls.filter(([, options]) => !countsFailures(options)))

function answer(path: string, options: unknown): unknown {
  if (path === 'listBulkJobs') {
    if (server.jobs instanceof ApiError) throw server.jobs
    return { items: server.jobs, total: server.jobs.length }
  }
  const [name = '', id = ''] = path.split('/')
  const found = Array.isArray(server.jobs) ? server.jobs.find((entry) => entry.id === id) : undefined
  if (name === 'readBulkJob') {
    if (found === undefined) throw new ApiError(404, 'no such job', 'NOT_FOUND')
    const { offset } = boundaryCast<{ query: { offset: number } }>(options, 'host').query
    const detail: BulkJobDetail = {
      ...found,
      failures: { items: server.failures.slice(offset, offset + 50), total: server.failures.length },
      left: { items: server.left.slice(offset, offset + 50), total: server.left.length },
      corrected: { items: [], total: 0 },
      ...(server.restored.length === 0 ? {} : { restored: { items: server.restored, total: server.restored.length } }),
    }
    return detail
  }
  if (name === 'cancelBulkJob' && found) return { ...found, state: 'cancelling' }
  if (name === 'retryBulkJob' && found)
    return {
      ...found,
      state: 'running',
      failed: found.failed - found.retryable,
      open: found.open + found.retryable,
      retryable: 0,
    }
  if (name === 'removeBulkJob') return { id }
  if (path === 'pages/trash/') return { items: server.trash, total: server.trash.length }
  if (name === 'listMediaTrash') return { items: [], total: 0 }
  if (name === 'pages') return { id: path.split('/')[2], title: `Page ${path.split('/')[2] ?? ''}` }
  throw new Error(`unexpected request ${path}`)
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
  api.mockReset()
  api.mockImplementation((route, options) => Promise.resolve().then(() => answer(route.path, options)))
  useState('kestrel-schema').value = {
    schema: boundaryCast<AdminSchema>(
      {
        locales: { all: ['en'], primary: 'en', prefixPrimary: false },
        collections,
        features: ['bulk'],
        capabilities: {},
      },
      'host',
    ),
    error: null,
    generation: 0,
  }
  Object.assign(server, { jobs: [], failures: [], left: [], restored: [], trash: [] })
})

let unmount = () => {}
afterEach(() => {
  unmount()
  vi.useRealTimers()
  clearBulkJobs()
  localStorage.clear()
  useToast().clear()
  useSchema().clear()
})

const later = (ms: number) => vi.advanceTimersByTimeAsync(ms)
const notice = () => document.querySelector('.bulk-notice')
const button = (name: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('button')].find((entry) => entry.textContent?.trim() === name)
const dialog = () => document.querySelector('[role="dialog"]')
const spoken = () => document.querySelector('.ui-live-status')?.textContent
const closeNotice = () =>
  document.querySelector<HTMLButtonElement>(`button[aria-label="${en['transfer.notice.dismiss']}"]`)?.click()
const textOf = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? ''

async function page() {
  const wrapper = await mountSuspended(BulkJobNotice, { attachTo: document.body })
  unmount = () => wrapper.unmount()
  await later(0)
  return wrapper
}

async function openResult() {
  button('View result')?.click()
  await later(0)
  await later(0)
}

describe('the notice of a job', () => {
  it('shows on opening a page how far a job is, without announcing it', async () => {
    server.jobs = [job()]
    await page()
    expect(textOf(notice())).toContain('Publish: 78 of 200. You can close the tab.')
    expect(notice()?.querySelector('[role="progressbar"]')?.getAttribute('aria-valuetext')).toBe('78 of 200')
    expect(spoken()).toBe('')
  })

  it('announces a job started here, its first failure and its end, each once', async () => {
    await page()
    useBulkJobs().note(job({ done: 0, open: 200 }))
    await later(0)
    expect(spoken()).toBe('Publish: 0 of 200. You can close the tab.')
    server.jobs = [job({ done: 40, open: 160 })]
    await later(1000)
    expect(spoken()).toBe('Publish: 0 of 200. You can close the tab.')
    server.jobs = [job({ done: 40, failed: 1, open: 159 })]
    await later(2000)
    expect(spoken()).toBe('1 with errors')
    server.jobs = [job({ state: 'finished', done: 198, failed: 2, open: 0, expiresAt: 5 })]
    await later(2000)
    expect(spoken()).toBe('198 published, 2 with errors.')
  })

  it('tells a job that went through in a toast, removes it and is gone, also on a page opened later', async () => {
    server.jobs = [job({ state: 'finished', done: 200, open: 0, expiresAt: 5 })]
    await page()
    expect(useToast().items.map((toast) => [toast.type, toast.message])).toEqual([['success', '200 published']])
    expect(sent()).toEqual(['removeBulkJob/j1'])
    expect(notice()).toBeNull()
  })

  it('says that a restore went through while what it corrected is still being read, and once when that read fails', async () => {
    server.jobs = [
      job({ action: 'restore', state: 'finished', total: 2, done: 2, open: 0, expiresAt: 5 }),
      job({ id: 'j2' }),
    ]
    const own = api.getMockImplementation()!
    api.mockImplementation((route, options) =>
      route.path.startsWith('readBulkJob')
        ? Promise.reject(new ApiError(500, 'broken', 'INTERNAL'))
        : own(route, options),
    )
    await page()
    await later(0)
    await later(2000)
    expect(jobPaths(api.mock.calls).filter((path) => path.startsWith('readBulkJob')).length).toBeGreaterThan(1)
    expect(useToast().items.map((toast) => [toast.type, toast.message])).toEqual([
      ['success', '2 entries in “Pages” restored'],
    ])
    expect(notice()).not.toBeNull()
    expect(document.body.textContent).not.toContain('restored')
  })

  it('keeps a restore that went through while a language of its entries is still in the trash', async () => {
    server.jobs = [job({ action: 'restore', state: 'finished', total: 1, done: 1, open: 0, expiresAt: 5 })]
    server.restored = [{ id: 'row', documentId: 'doc' }]
    server.trash = [
      { id: 'row-german', kind: 'translation', documentId: 'doc', locale: 'de', fields: {}, expiresAt: 9 },
    ]
    await page()
    await later(0)

    await vi.waitFor(() => expect(button(en['bulkJob.showResult'])).toBeDefined())
    expect(notice()?.textContent).toContain(en['bulkJob.leftInTrash'])
    expect(sent()).not.toContain('removeBulkJob/j1')
  })

  it('says also of a restore with failed entries that a language of the restored ones is still in the trash', async () => {
    server.jobs = [job({ action: 'restore', state: 'finished', total: 2, done: 1, failed: 1, open: 0, expiresAt: 5 })]
    server.restored = [{ id: 'row', documentId: 'doc' }]
    server.trash = [
      {
        id: 'row-german',
        type: 'pages',
        documentId: 'doc',
        kind: 'translation',
        locale: 'de',
        fields: { title: 'Hafen' },
        deletedAt: 1,
        deletedBy: null,
        expiresAt: 2,
        translations: [],
      },
    ]
    await page()
    await later(0)

    await vi.waitFor(() => expect(notice()?.textContent).toContain(en['bulkJob.leftInTrash']))
  })

  it('keeps a restore that went through where the trash cannot be read, and says that it was not checked', async () => {
    server.jobs = [job({ action: 'restore', state: 'finished', total: 1, done: 1, open: 0, expiresAt: 5 })]
    server.restored = [{ id: 'row', documentId: 'doc' }]
    const own = api.getMockImplementation()!
    api.mockImplementation((route, options) =>
      route.path === 'pages/trash/' ? Promise.reject(new ApiError(500, 'broken', 'INTERNAL')) : own(route, options),
    )
    await page()
    await later(0)

    await vi.waitFor(() => expect(notice()?.textContent).toContain(en['bulkJob.trashUnchecked']))
    expect(button(en['bulkJob.showResult'])).toBeDefined()
    expect(sent()).not.toContain('removeBulkJob/j1')
  })

  it('says what a restore that went through corrected in the same message, and keeps the job for its result', async () => {
    server.jobs = [job({ action: 'restore', state: 'finished', total: 2, done: 2, open: 0, expiresAt: 5 })]
    const own = api.getMockImplementation()!
    api.mockImplementation(async (route, options) => {
      const said = await own(route, options)
      if (!route.path.startsWith('readBulkJob')) return said
      const _corrected = {
        corrections: [{ path: '/title', changes: ['control-characters'], removed: ['U+0000'] }],
        total: 1,
      }
      return { ...boundaryCast<object>(said, 'host'), corrected: { items: [{ id: 't1', _corrected }], total: 1 } }
    })
    await page()
    await later(0)
    expect(
      useToast().items.map((toast) => [
        toast.type,
        typeof toast.message === 'string' ? toast.message : toast.message.lines,
      ]),
    ).toEqual([['success', ['Title: Removed null character, which cannot be stored.']]])
    expect(messageOf(useToast().items[0]!.message)).toBe('2 entries in “Pages” restored. Adjusted in the process:')
    expect(jobPaths(api.mock.calls)).toEqual(['readBulkJob/j1', 'readBulkJob/j1'])
    expect(button('View result')).toBeDefined()
    closeNotice()
    await later(0)
    expect(jobPaths(api.mock.calls).at(-1)).toBe('removeBulkJob/j1')
  })

  it('keeps a job that corrected a value, and its result leads to the entry', async () => {
    server.jobs = [job({ state: 'finished', total: 1, done: 1, open: 0, expiresAt: 5 })]
    const own = api.getMockImplementation()!
    api.mockImplementation(async (route, options) => {
      const said = await own(route, options)
      if (!route.path.startsWith('readBulkJob')) return said
      const _corrected = { corrections: [{ path: '/link/hash', changes: ['address-form'] }], total: 1 }
      return { ...boundaryCast<object>(said, 'host'), corrected: { items: [{ id: 't1', _corrected }], total: 1 } }
    })
    await page()
    await later(0)
    expect(messageOf(useToast().items[0]!.message)).toBe('1 published. Adjusted in the process:')
    expect(jobPaths(api.mock.calls)).toEqual(['readBulkJob/j1'])
    await openResult()
    await later(0)
    expect(textOf(dialog())).toContain('# removed at the start.')
    expect([...dialog()!.querySelectorAll('a')].map((link) => link.getAttribute('href'))).toEqual(['/admin/pages/t1'])
  })

  it('says once that a kept job corrected something, also on a page loaded again', async () => {
    server.jobs = [job({ state: 'finished', total: 1, done: 1, open: 0, expiresAt: 5 })]
    const own = api.getMockImplementation()!
    api.mockImplementation(async (route, options) => {
      const said = await own(route, options)
      if (!route.path.startsWith('readBulkJob')) return said
      const _corrected = { corrections: [{ path: '/link/hash', changes: ['address-form'] }], total: 1 }
      return { ...boundaryCast<object>(said, 'host'), corrected: { items: [{ id: 't1', _corrected }], total: 1 } }
    })
    await page()
    await later(0)
    expect(useToast().items).toHaveLength(1)
    unmount()
    useToast().clear()
    clearBulkJobs()
    await page()
    await later(0)
    expect(useToast().items).toEqual([])
    expect(button('View result')).toBeDefined()
  })

  it('cancels on request and keeps the focus on the button while the entry under way ends', async () => {
    server.jobs = [job()]
    await page()
    button('Cancel')?.focus()
    button('Cancel')?.click()
    await later(0)
    expect(textOf(notice())).toContain('Publish is being cancelled: 78 of 200.')
    expect(document.activeElement).toBe(button('Cancel'))
    expect(button('Cancel')?.getAttribute('aria-disabled')).toBe('true')
    server.jobs = [job({ state: 'cancelled', done: 79, open: 121, expiresAt: 5 })]
    await later(1000)
    expect(textOf(notice())).toContain('Publish cancelled: 79 done, 121 not carried out.')
    expect(notice()?.contains(document.activeElement)).toBe(true)
    button('Run the rest')?.click()
    await later(0)
    expect(sent()).toEqual(['cancelBulkJob/j1', 'retryBulkJob/j1'])
    expect(textOf(notice())).toContain('You can close the tab.')
  })

  it('says that the server is away and the job goes on, and takes that back', async () => {
    server.jobs = [job()]
    await page()
    server.jobs = new ApiError(0, 'no answer', 'INTERNAL', true, undefined, undefined, undefined, { reached: false })
    await later(2000 + 2000 + 4000)
    expect(textOf(notice())).toContain(en['bulkJob.away_one'])
    expect(textOf(notice())).toContain(en['bulkJob.away.fix'])
    expect(spoken()).toContain(en['bulkJob.away_one'])
    server.jobs = [job({ done: 90, open: 110 })]
    await later(8000)
    expect(textOf(notice())).toContain('90 of 200')
  })

  it('leads to the sign-in once the session has ended', async () => {
    server.jobs = [job()]
    await page()
    server.jobs = new ApiError(401, 'no session', 'UNAUTHENTICATED')
    await later(2000)
    expect(textOf(notice())).toContain(en['bulkJob.signedOut_one'])
    expect(notice()?.querySelector('a')?.getAttribute('href')).toBe('/admin/login')
  })
})

describe('the result of a job', () => {
  const ended = job({ state: 'finished', total: 25, done: 23, failed: 2, open: 0, retryable: 1, expiresAt: 5 })

  async function opened() {
    server.jobs = [ended]
    server.failures = [
      failure('a'),
      failure('b', { code: 'TRANSIENT', step: 'content.update:pages', retryable: true, details: undefined }),
    ]
    await page()
    await openResult()
  }

  it('lists each entry by its title with cause and fix, and what can be tried again first', async () => {
    await opened()
    expect(textOf(dialog()?.querySelector('h2'))).toBe('Publish: 2 of 25 with errors')
    expect([...(dialog()?.querySelectorAll('h3') ?? [])].map(textOf)).toEqual(['Can be tried again', 'Not possible'])
    const rows = [...(dialog()?.querySelectorAll('.bulk-result__row') ?? [])].map(textOf)
    expect(rows[0]).toContain('Page b')
    expect(rows[1]).toContain(`Page a${en['list.statusStale']}`)
    expect(rows[1]).toContain(en['list.statusStale.fix'])
    expect(textOf(dialog())).not.toMatch(/raw text|CONFLICT|TRANSIENT/)
  })

  it('tries the entries again that can go through, and closes', async () => {
    await opened()
    button('Retry 1')?.click()
    await later(0)
    await later(0)
    expect(sent().slice(0, 2)).toEqual(['readBulkJob/j1', 'retryBulkJob/j1'])
    expect(dialog()).toBeNull()
    expect(button('View result')).toBeUndefined()
    await later(50)
    expect(notice()?.contains(document.activeElement)).toBe(true)
  })

  it('stays on the server when the notice is closed before anybody looked, and goes when it was read', async () => {
    server.jobs = [{ ...ended, retryable: 0 }]
    server.failures = [failure('a'), failure('b')]
    await page()
    closeNotice()
    await later(0)
    expect(notice()).toBeNull()
    expect(sent()).toEqual([])

    unmount()
    clearBulkJobs()
    await page()
    await openResult()
    expect(button('Delete job')).toBeUndefined()
    button('Close')?.click()
    await later(0)
    closeNotice()
    await later(0)
    expect(sent()).toEqual(['readBulkJob/j1', 'readBulkJob/j1', 'removeBulkJob/j1'])
  })

  it('offers nothing for a result the server no longer has, and takes the notice away', async () => {
    server.jobs = [ended, job({ id: 'j2' })]
    await page()
    server.jobs = [job({ id: 'j2' })]
    button('View jobs')?.click()
    await later(0)
    await openResult()
    expect(textOf(dialog())).toContain(en['bulkJob.gone'])
    expect(button('Retry 1')).toBeUndefined()
    expect(textOf(notice())).toContain('Publish: 78 of 200')
    expect(dialog()?.contains(button('View jobs') ?? null)).toBe(true)
  })

  it('names loading the result apart from running the job again', async () => {
    server.jobs = [ended]
    api.mockImplementation((route, options) =>
      Promise.resolve().then(() => {
        if (route.path.startsWith('readBulkJob')) throw new ApiError(500, 'boom', 'INTERNAL')
        return answer(route.path, options)
      }),
    )
    await page()
    await openResult()
    expect(textOf(dialog()?.querySelector('.ui-alert'))).toContain(
      `${en['bulkJob.resultFailed']} ${en['reason.serverError']}`,
    )
    expect(textOf(dialog()?.querySelector('.ui-alert'))).toContain(en['reason.details.editor'])
    expect(textOf(dialog()?.querySelector('.ui-alert button'))).toBe('Reload the result')
  })

  it('offers to run the job again or to remove it only once its result is there to look at', async () => {
    server.jobs = [ended]
    server.failures = [failure('a'), failure('b', { retryable: true })]
    let show = () => {}
    const shown = new Promise<void>((resolve) => {
      show = resolve
    })
    let failing = true
    api.mockImplementation(async (route, options) => {
      if (route.path.startsWith('readBulkJob')) {
        if (failing) throw new ApiError(500, 'boom', 'INTERNAL')
        await shown
      }
      return answer(route.path, options)
    })
    await page()
    await openResult()
    const offered = () => ['Retry 1', 'Delete job'].filter((name) => button(name) !== undefined)
    await vi.waitFor(() => expect(button('Reload the result')).toBeDefined())
    expect(offered()).toEqual([])
    failing = false
    button('Reload the result')?.click()
    await later(0)
    expect(offered()).toEqual([])
    show()
    await vi.waitFor(() => expect(offered()).toEqual(['Retry 1', 'Delete job']))
  })

  it('removes a job with entries left on request, says what stays, and leaves the focus on the page', async () => {
    const main = document.createElement('main')
    main.id = 'admin-main'
    main.tabIndex = -1
    document.body.append(main)
    onTestFinished(() => main.remove())
    await opened()
    expect(dialog()?.querySelector('.ui-field-help')).toBeNull()

    button('Delete job')?.click()
    const stayed = await replyToQuestion(false)
    expect(stayed).toEqual({
      title: en['ask.removeJob.title'].replace('{action}', 'Publish'),
      text: en['bulkJob.removeHelp'],
      confirm: 'Delete job',
      keep: en['ask.removeJob.keep'],
    })
    expect(stayed.title).toContain('“Publish”')
    expect(stayed.text).not.toContain('Delete job')
    expect(sent()).toEqual(['readBulkJob/j1'])
    expect(dialog()).not.toBeNull()

    button('Delete job')?.click()
    await replyToQuestion(true)
    await later(0)
    await later(0)
    expect(sent()).toEqual(['readBulkJob/j1', 'readBulkJob/j1', 'removeBulkJob/j1'])
    expect(dialog()).toBeNull()
    expect(notice()).toBeNull()
    await later(50)
    expect(document.activeElement).toBe(main)
  })

  it('goes back to the other jobs after one was removed', async () => {
    server.jobs = [ended, job({ id: 'j2' })]
    server.failures = [failure('a')]
    await page()
    button('View jobs')?.click()
    await later(0)
    await openResult()
    button('Delete job')?.click()
    await replyToQuestion(true)
    await later(0)
    await later(0)
    expect(textOf(dialog()?.querySelector('h2'))).toBe('Jobs')
    expect(dialog()?.querySelectorAll('.ui-progress-row__title')).toHaveLength(1)
  })

  it('shows the entries of a job started here under the names they were chosen by, also where one is gone', async () => {
    const started = { ...ended, failed: 3, done: 22, body: { locale: 'de' } }
    useBulkJobs().note(started, { names: { a: 'Anfahrt', b: 'Team' } })
    server.jobs = [started]
    server.failures = [failure('a', { code: 'NOT_FOUND', details: undefined }), failure('b'), failure('c')]
    await page()
    await openResult()
    expect(textOf(dialog())).toContain('Language: DE')
    const chips = [...(dialog()?.querySelectorAll('.bulk-result__row .ui-reference-list__chip') ?? [])]
    expect(chips.map((chip) => [textOf(chip), chip.getAttribute('href')])).toEqual([
      ['Anfahrt', null],
      ['Team', '/admin/pages/b?locale=de'],
      ['Page c', '/admin/pages/c?locale=de'],
    ])
    expect(
      api.mock.calls
        .filter(([route]) => route.path.startsWith('pages/'))
        .map(([route, options]) => [route.path, boundaryCast<{ query?: unknown }>(options, 'host').query]),
    ).toEqual([['pages/readAny/c', { locale: 'de' }]])
  })

  it.each<[string, Partial<BulkJob>]>([
    ['the body', { body: { locale: 'de', status: 'published' } }],
    ['the query, as for a workflow step', { body: { comment: 'ok' }, query: { locale: 'de' } }],
  ])('opens the entries in the language %s of the job names, also on a page loaded later', async (_case, over) => {
    server.jobs = [{ ...ended, ...over, failed: 1, open: 1, state: 'cancelled' }]
    server.failures = [failure('b')]
    server.left = ['c']
    await page()
    await openResult()
    expect(textOf(dialog())).toContain('Language: DE')
    const chips = [...(dialog()?.querySelectorAll('.bulk-result__row .ui-reference-list__chip') ?? [])]
    expect(chips.map((chip) => [textOf(chip), chip.getAttribute('href')])).toEqual([
      ['Page b', '/admin/pages/b?locale=de'],
      ['Page c', '/admin/pages/c?locale=de'],
    ])
    expect(
      api.mock.calls
        .filter(([route]) => route.path.startsWith('pages/'))
        .map(([, options]) => boundaryCast<{ query?: unknown }>(options, 'host').query),
    ).toEqual([{ locale: 'de' }, { locale: 'de' }])
  })

  it.each([
    ['named', { a: 'Anfahrt' }, 'Anfahrt'],
    ['unnamed', {}, 'Deleted entry'],
  ])('leads nowhere from a %s entry that was deleted although a later step failed', async (_case, names, label) => {
    const deleting = { ...ended, action: 'delete', failed: 1, done: 24 }
    useBulkJobs().note(deleting, { names })
    server.jobs = [deleting]
    server.failures = [failure('a', { code: 'INTERNAL', written: true, step: 'delivery.mark', details: undefined })]
    await page()
    await openResult()
    const chip = dialog()?.querySelector('.bulk-result__row .ui-reference-list__chip')
    expect([textOf(chip), chip?.getAttribute('href')]).toEqual([label, null])
  })

  it('names an entry that is gone and whose name this page does not know as deleted', async () => {
    server.jobs = [{ ...ended, failed: 3, done: 22 }]
    server.failures = [failure('a', { code: 'NOT_FOUND', details: undefined }), failure('b'), failure('c')]
    const slow = new Promise<never>(() => {})
    api.mockImplementation((route, options) => {
      if (route.path === 'pages/readAny/a') return slow
      if (route.path === 'pages/readAny/b') return Promise.reject(new ApiError(404, 'gone', 'NOT_FOUND'))
      return Promise.resolve().then(() => answer(route.path, options))
    })
    await page()
    await openResult()
    const chips = [...(dialog()?.querySelectorAll('.bulk-result__row .ui-reference-list__chip') ?? [])]
    expect(chips.map((chip) => [textOf(chip), chip.getAttribute('href')])).toEqual([
      ['Deleted entry', null],
      ['Deleted entry', null],
      ['Page c', '/admin/pages/c'],
    ])
    expect(
      [...(dialog()?.querySelectorAll('.bulk-result__row') ?? [])].map((row) =>
        textOf(row).includes(en['list.entryGone.fix']),
      ),
    ).toEqual([true, true, false])
  })

  it('names no language where every one is deleted, and opens one in the language of the list', async () => {
    useBulkJobs().note({ ...ended, action: 'delete' }, { locale: 'de', names: { a: 'Anfahrt' } })
    server.jobs = [{ ...ended, action: 'delete' }]
    server.failures = [failure('a')]
    await page()
    await openResult()
    expect(textOf(dialog())).not.toContain('Language')
    expect(dialog()?.querySelector('.bulk-result__row .ui-reference-list__chip')?.getAttribute('href')).toBe(
      '/admin/pages/a?locale=de',
    )
  })

  it('names the entries a halted job did not reach', async () => {
    server.jobs = [
      job({
        state: 'stopped',
        total: 25,
        done: 24,
        open: 1,
        stop: { code: 'right-withdrawn', message: 'raw', fix: 'raw' },
      }),
    ]
    server.left = ['c']
    await page()
    expect(textOf(notice())).toContain(en['reason.bulkStop.right-withdrawn'])
    expect(textOf(notice())).toContain(en['reason.bulkStop.right-withdrawn.fix'])
    button('View result')?.click()
    await later(0)
    await later(0)
    expect(textOf(dialog()?.querySelector('h2'))).toBe('Publish halted')
    expect(textOf(dialog())).toContain('Not carried outPage c')
    expect(button('Continue')).toBeDefined()
  })

  it('says how many entries are not listed yet, loads them in pages, and stays until all were there to read', async () => {
    server.jobs = [job({ state: 'finished', total: 120, done: 0, failed: 120, open: 0, expiresAt: 5 })]
    server.failures = Array.from({ length: 120 }, (_, n) => failure(`e${n}`))
    await page()
    await openResult()
    const rows = () => dialog()?.querySelectorAll('.bulk-result__row').length
    const more = () => textOf(dialog()?.querySelector('.bulk-result__below'))
    await vi.waitFor(() => expect(rows()).toBe(50))
    expect(more()).toBe('and 70 more')
    button('Show more')?.click()
    await vi.waitFor(() => expect(rows()).toBe(100))
    expect(more()).toBe('and 20 more')
    button('Close')?.click()
    await later(0)
    closeNotice()
    await later(0)
    expect(sent().filter((path) => path.startsWith('remove'))).toEqual([])

    clearBulkJobs()
    unmount()
    await page()
    await openResult()
    await vi.waitFor(() => expect(rows()).toBe(50))
    button('Show more')?.click()
    await vi.waitFor(() => expect(rows()).toBe(100))
    button('Show more')?.click()
    await vi.waitFor(() => expect(rows()).toBe(120))
    expect(more()).toBe('')
    expect(button('Show more')).toBeUndefined()
    button('Close')?.click()
    await later(0)
    closeNotice()
    await later(0)
    expect(sent().at(-1)).toBe('removeBulkJob/j1')
  })
})

describe('several jobs', () => {
  it('share one line and a dialog that lists them, one of which opens its result', async () => {
    server.jobs = [job(), job({ id: 'j2', action: 'delete', state: 'cancelled', done: 20, open: 180, expiresAt: 5 })]
    server.left = ['c']
    await page()
    expect(textOf(notice())).toContain('1 of 2 jobs is still running.')
    button('View jobs')?.click()
    await later(0)
    expect([...(dialog()?.querySelectorAll('.ui-progress-row__title') ?? [])].map(textOf)).toEqual([
      'Publish · Pages',
      'Delete · Pages',
    ])
    button('View result')?.click()
    await later(0)
    await later(0)
    expect(textOf(dialog()?.querySelector('h2'))).toBe('Delete cancelled')
    button('View jobs')?.click()
    await later(0)
    expect(textOf(dialog()?.querySelector('h2'))).toBe('Jobs')
  })
})

describe('a job with entries the server did not run', () => {
  const paused = (id: string) =>
    failure(id, {
      code: 'TRANSIENT',
      retryable: true,
      step: 'references.guard:pages',
      details: { reason: 'reference-index-building' },
    })

  it('counts them apart from the failed ones, in the line and aloud', async () => {
    server.jobs = [job({ state: 'running' })]
    await page()
    server.jobs = [job({ state: 'finished', total: 6, done: 3, failed: 3, open: 0, retryable: 2 })]
    server.failures = [failure('a'), paused('b'), paused('c')]
    await later(5000)
    await later(0)
    expect(textOf(notice())).toContain(en['list.notRunCount'].replace('{n}', '2'))
    expect(textOf(notice())).not.toContain(`3 ${en['bulkJob.partlyFailed'].split('{failed} ')[1]!.split(',')[0]}`)
    expect(spoken()).toContain(en['list.notRunCount'].replace('{n}', '2'))
    expect(button(en['bulkJob.failedCount'].replace('{n}', '1')) ?? button('View result')).toBeDefined()
  })

  it('does not count an entry as not run that was written before the server stopped answering it', async () => {
    server.jobs = [job({ state: 'finished', total: 4, done: 3, failed: 1, open: 0, retryable: 1 })]
    server.failures = [
      failure('a', {
        code: 'TRANSIENT',
        retryable: true,
        written: true,
        step: 'site.indexPath:pages',
        details: { reason: 'site-paths-building' },
      }),
    ]
    await page()
    await later(0)
    expect(textOf(notice())).not.toContain(en['list.notRunCount'].replace('{n}', '1'))
  })

  it('counts an entry the job gave up on while the page addresses were recorded as not run, like a run in the browser', async () => {
    server.jobs = [job({ state: 'finished', total: 4, done: 3, failed: 1, open: 0, retryable: 1 })]
    server.failures = [
      failure('a', {
        code: 'TRANSIENT',
        retryable: true,
        step: 'site.indexPath:pages',
        details: { reason: 'site-paths-building' },
      }),
    ]
    await page()
    await later(0)
    expect(textOf(notice())).toContain(en['list.notRunCount'].replace('{n}', '1'))
  })
})
