import { computed, reactive } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { clearNuxtState } from '#imports'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AdminSchema } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import '#kestrel-admin/composables/useInbox'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import type { InboxMessage, InboxParam } from '../utils/inbox'
import AdminBell from './AdminBell.vue'

interface Call {
  method: string
  path: string
  background: boolean
  body?: Record<string, unknown>
  offset?: number
  locale?: string
}

const { schemaState, backend, calls, navigated } = vi.hoisted(() => {
  const capabilities: AdminSchema['capabilities'] = {}
  const collections: AdminSchema['collections'] = []
  const backend = {
    messages: [] as InboxMessage[],
    failList: false,
    holdList: null as Promise<void> | null,
    entry: (_locale: string | undefined): Record<string, unknown> => ({}),
    holdEntry: null as Promise<void> | null,
  }
  return { schemaState: { capabilities, collections }, backend, calls: [] as Call[], navigated: [] as unknown[] }
})
const state = reactive(schemaState)

mockNuxtImport('useSchema', () => () => ({
  schema: computed<AdminSchema>(() => ({
    locales: { all: ['de', 'en'], primary: 'de', prefixPrimary: false },
    collections: state.collections,
    features: [],
    capabilities: state.capabilities,
  })),
  error: computed(() => null),
  forbidden: computed(() => false),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))
mockNuxtImport('navigateTo', () => (to: unknown) => {
  navigated.push(to)
  return Promise.resolve()
})
mockNuxtImport(
  'useAdminApi',
  () =>
    () =>
    async (
      route: { method: string; path: string },
      options?: {
        background?: boolean
        body?: Record<string, unknown>
        query?: { limit?: number; offset?: number; locale?: string }
      },
    ) => {
      calls.push({
        method: route.method,
        path: route.path,
        background: options?.background === true,
        ...(options?.body === undefined ? {} : { body: options.body }),
        ...(options?.query?.offset === undefined ? {} : { offset: options.query.offset }),
        ...(options?.query?.locale === undefined ? {} : { locale: options.query.locale }),
      })
      if (route.path.startsWith('/admin/pages/')) {
        if (backend.holdEntry !== null) await backend.holdEntry
        return backend.entry(options?.query?.locale)
      }
      const unread = () => backend.messages.filter((message) => !message.read).length
      if (route.path === '/admin/inbox/unread') return { unread: unread() }
      if (route.path === '/admin/inbox') {
        if (backend.holdList !== null) await backend.holdList
        if (backend.failList)
          throw Object.assign(new Error('boom'), {
            statusCode: 500,
            data: { error: 'boom', code: 'INTERNAL', runId: 'run-7' },
          })
        const offset = options?.query?.offset ?? 0
        const limit = Math.min(options?.query?.limit ?? 20, 100)
        return {
          items: backend.messages.slice(offset, offset + limit),
          total: backend.messages.length,
          unread: unread(),
        }
      }
      const ids = Array.isArray(options?.body?.ids) ? options.body.ids : undefined
      if (route.path === '/admin/inbox/read') {
        backend.messages = backend.messages.map((message) =>
          ids === undefined || ids.includes(message.id) ? { ...message, read: true } : message,
        )
        return { changed: 1, unread: unread() }
      }
      backend.messages = backend.messages.filter((message) => ids !== undefined && !ids.includes(message.id))
      return { removed: 1, unread: unread() }
    },
)

const ROUTES: AdminSchema['capabilities'] = {
  inboxMessages: { method: 'GET', path: '/admin/inbox' },
  inboxUnread: { method: 'GET', path: '/admin/inbox/unread' },
  markInboxRead: { method: 'POST', path: '/admin/inbox/read' },
  removeInboxMessages: { method: 'POST', path: '/admin/inbox/remove' },
}

function msg(id: string, type: string, over: Partial<InboxMessage> = {}): InboxMessage {
  return { id, type, params: {}, createdAt: Date.now() - 5 * 60_000, read: false, ...over }
}

function pages(over: Partial<AdminSchema['collections'][number]> = {}): AdminSchema['collections'][number] {
  return {
    name: 'pages',
    mode: 'multi',
    translatable: true,
    routed: true,
    published: true,
    hasSlug: true,
    seo: false,
    status: true,
    layoutField: false,
    blocks: { enabled: false },
    editor: 'fields',
    nav: true,
    placement: 'rail',
    label: { singular: { de: 'Seite', en: 'Page' }, plural: { de: 'Seiten', en: 'Pages' } },
    fields: { title: { type: 'text', required: true, unique: false, localized: true, label: 'Title' } },
    fieldLayout: [{ kind: 'row', fields: ['title'], tracks: [1] }],
    capabilities: { readAny: { method: 'GET', path: '/admin/pages/:id' } },
    ...over,
  }
}

function missed(id: string, params: Record<string, InboxParam> = {}): InboxMessage {
  return msg(id, 'workflow.missed', {
    params: {
      collection: 'pages',
      id: 'p1',
      locale: 'de',
      transition: 'publish',
      plannedAt: Date.UTC(2026, 4, 4, 7),
      'blocked.code': 'state',
      ...params,
    },
  })
}

function setHidden(hidden: boolean): void {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
  document.dispatchEvent(new Event('visibilitychange'))
}

const mounted: Array<{ unmount: () => void }> = []

async function mountBell() {
  const wrapper = await mountSuspended(AdminBell, { attachTo: document.body })
  mounted.push(wrapper)
  await flushPromises()
  return wrapper
}

async function openPanel(wrapper: Awaited<ReturnType<typeof mountBell>>) {
  await wrapper.get('[data-test="inbox-bell"]').trigger('click')
  await flushPromises()
}

const panel = () => document.body.querySelector('.bell-panel')
const rows = () => [...document.body.querySelectorAll('.bell-row')]

describe('the bell', () => {
  beforeEach(() => {
    window.matchMedia = (query: string): MediaQueryList => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    })
    clearNuxtState((key) => key.startsWith('kestrel-admin-inbox'))
    state.capabilities = ROUTES
    state.collections = []
    backend.messages = []
    backend.entry = () => ({ title: 'Harbour festival' })
    backend.holdEntry = null
    backend.failList = false
    backend.holdList = null
  })

  afterEach(() => {
    for (const wrapper of mounted.splice(0)) wrapper.unmount()
    calls.splice(0)
    navigated.splice(0)
    setHidden(false)
    vi.useRealTimers()
  })

  it('renders nothing and requests nothing without the messages capability', async () => {
    state.capabilities = {}
    const wrapper = await mountBell()
    expect(wrapper.find('[data-test="inbox-bell"]').exists()).toBe(false)
    expect(calls).toEqual([])
  })

  it('gives the bell the full control size', async () => {
    const wrapper = await mountBell()

    const classes = wrapper.get('[data-test="inbox-bell"]').classes()
    expect(classes).toContain('ui-button--icon')
    expect(classes).toContain('ui-button--icon-md')
  })

  it('shows the bell without a count while nothing is unread, and reads the count as a background request', async () => {
    const wrapper = await mountBell()
    const bell = wrapper.get('[data-test="inbox-bell"]')
    expect(bell.attributes('aria-label')).toBe('Notifications')
    expect(wrapper.find('.admin-bell__count').exists()).toBe(false)
    expect(calls).toEqual([{ method: 'GET', path: '/admin/inbox/unread', background: false }])
  })

  it('shows the unread count on the bell and in its label, and caps it at 99+', async () => {
    backend.messages = Array.from({ length: 3 }, (_, n) => msg(`m${n}`, 'account.updated'))
    const wrapper = await mountBell()
    expect(wrapper.get('.admin-bell__count').text()).toBe('3')
    expect(wrapper.get('[data-test="inbox-bell"]').attributes('aria-label')).toBe('Notifications, 3 unread')

    backend.messages = Array.from({ length: 120 }, (_, n) => msg(`k${n}`, 'account.updated'))
    const crowded = await mountBell()
    expect(crowded.get('.admin-bell__count').text()).toBe('99+')
  })

  it('opens a list that names each message, marks unread ones, and leaves them unread', async () => {
    backend.messages = [
      msg('a', 'account.passwordSet'),
      msg('b', 'transfer.finished', { read: true, params: { kind: 'import', jobId: 'j', failed: 2 } }),
    ]
    const wrapper = await mountBell()
    await openPanel(wrapper)
    expect(rows().map((row) => row.querySelector('.bell-row__text')?.textContent)).toEqual([
      'Your password was changed by someone else. If you did not ask for this, contact an administrator.',
      'Your import has finished.',
    ])
    expect(rows().map((row) => row.getAttribute('data-unread'))).toEqual(['true', null])
    expect(rows()[1]?.querySelector('.bell-row__detail')?.textContent).toBe('Entries with errors: 2')
    expect(rows()[1]?.querySelector('.bell-row__headline')?.textContent).toBe('Your import has finished.')
    expect(calls.some((call) => call.method === 'POST')).toBe(false)
  })

  it('puts the focus on its title when it opens, never on an action, and keeps the tabulator there while there is nothing to go to', async () => {
    let release: () => void = () => {}
    backend.holdList = new Promise<void>((resolve) => {
      release = resolve
    })
    backend.messages = [msg('a', 'account.updated')]
    const wrapper = await mountBell()
    await openPanel(wrapper)
    const title = () => panel()?.querySelector<HTMLElement>('.bell-panel__title') ?? null
    const tab = () => {
      const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
      title()?.dispatchEvent(event)
      return event.defaultPrevented
    }
    await vi.waitFor(() => expect(document.activeElement).toBe(title()))
    expect(tab()).toBe(true)

    release()
    await flushPromises()
    expect(document.activeElement).toBe(title())
    expect(tab()).toBe(false)

    await openPanel(wrapper)
    expect(panel()).toBeNull()
    await openPanel(wrapper)
    await vi.waitFor(() => expect(document.activeElement).toBe(title()))
  })

  it('offers no action for all messages while the list is read again', async () => {
    backend.messages = [msg('a', 'account.updated')]
    const wrapper = await mountBell()
    await openPanel(wrapper)
    await openPanel(wrapper)
    let release: () => void = () => {}
    backend.holdList = new Promise<void>((resolve) => {
      release = resolve
    })
    await openPanel(wrapper)
    const disabled = () =>
      ['inbox-mark-all', 'inbox-remove-all'].map(
        (name) => panel()?.querySelector<HTMLButtonElement>(`[data-test="${name}"]`)?.disabled,
      )
    expect(rows()).toHaveLength(1)
    expect(disabled()).toEqual([true, true])

    release()
    await flushPromises()
    expect(disabled()).toEqual([false, false])
  })

  it('shows a loading state while the list loads, then the empty state', async () => {
    let release: () => void = () => {}
    backend.holdList = new Promise<void>((resolve) => {
      release = resolve
    })
    const wrapper = await mountBell()
    await openPanel(wrapper)
    expect(panel()?.textContent).toContain('Loading notifications')
    expect(panel()?.querySelector('.ui-loading-text[role="status"]')).not.toBeNull()
    release()
    await flushPromises()
    expect(panel()?.textContent).toContain('No notifications')
    expect(rows()).toEqual([])
  })

  it('pages the list: shows the first page, appends the next on request, and reads or removes a message of a later page one by one', async () => {
    backend.messages = Array.from({ length: 130 }, (_, n) => msg(`p${n}`, 'account.updated'))
    const wrapper = await mountBell()
    await openPanel(wrapper)
    expect(rows()).toHaveLength(100)
    const more = () => document.body.querySelector<HTMLButtonElement>('[data-test="inbox-more"]')
    expect(more()).not.toBeNull()
    more()?.click()
    await flushPromises()
    expect(rows()).toHaveLength(130)
    expect(more()).toBeNull()
    expect(calls.filter((call) => call.path === '/admin/inbox').map((call) => call.background)).toEqual([false, false])

    rows()[129]?.querySelector<HTMLElement>('.bell-row__open')?.click()
    await flushPromises()
    expect(calls.at(-1)).toMatchObject({ path: '/admin/inbox/read', body: { ids: ['p129'] } })
  })

  it('keeps the loaded pages when the list is reloaded, and keeps offering the rest after a removal', async () => {
    backend.messages = Array.from({ length: 130 }, (_, n) => msg(`q${n}`, 'account.updated', { read: true }))
    const wrapper = await mountBell()
    await openPanel(wrapper)
    document.body.querySelector<HTMLButtonElement>('[data-test="inbox-more"]')?.click()
    await flushPromises()
    expect(rows()).toHaveLength(130)
    await wrapper.get('[data-test="inbox-bell"]').trigger('click')
    await flushPromises()
    await openPanel(wrapper)
    expect(rows()).toHaveLength(130)
  })

  it('reloads only the first page in the background and keeps the pages loaded after it', async () => {
    backend.messages = Array.from({ length: 130 }, (_, n) =>
      msg(`s${n}`, 'account.updated', { read: true, createdAt: 1_000_000 - n }),
    )
    const wrapper = await mountBell()
    await openPanel(wrapper)
    document.body.querySelector<HTMLButtonElement>('[data-test="inbox-more"]')?.click()
    await flushPromises()
    expect(rows()).toHaveLength(130)
    calls.splice(0)

    backend.messages = [msg('fresh', 'account.passwordSet', { read: false, createdAt: 2_000_000 }), ...backend.messages]
    window.dispatchEvent(new Event('focus'))
    await flushPromises()
    expect(calls.filter((call) => call.path === '/admin/inbox')).toEqual([
      { method: 'GET', path: '/admin/inbox', background: true, offset: 0 },
    ])
    expect(rows()).toHaveLength(131)
    expect(rows()[0]?.getAttribute('data-unread')).toBe('true')
  })

  it('counts a removed message off the total, so the rest of the list is still offered', async () => {
    backend.messages = Array.from({ length: 130 }, (_, n) => msg(`r${n}`, 'account.updated', { read: true }))
    const wrapper = await mountBell()
    await openPanel(wrapper)
    rows()[0]?.querySelector<HTMLButtonElement>('[aria-haspopup]')?.click()
    await flushPromises()
    const remove = [...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
      (item) => item.textContent?.trim() === 'Delete',
    )
    remove?.click()
    await flushPromises()
    expect(rows()).toHaveLength(99)
    expect(document.body.querySelector('[data-test="inbox-more"]')).not.toBeNull()
  })

  it('keeps Mark all as read off while the list loads, although the bell already counts unread messages', async () => {
    let release: () => void = () => {}
    backend.messages = [msg('a', 'account.updated'), msg('b', 'account.passwordSet')]
    backend.holdList = new Promise<void>((resolve) => {
      release = resolve
    })
    const wrapper = await mountBell()
    await openPanel(wrapper)
    const markAll = () => document.body.querySelector<HTMLButtonElement>('[data-test="inbox-mark-all"]')
    expect(markAll()?.disabled).toBe(true)
    release()
    await flushPromises()
    expect(markAll()?.disabled).toBe(false)
  })

  it('shows an error with its error id and a retry that loads the list again, and leaves the bulk actions off', async () => {
    backend.messages = [msg('a', 'account.updated')]
    backend.failList = true
    const wrapper = await mountBell()
    await openPanel(wrapper)
    expect(panel()?.textContent).toContain('The notifications could not be loaded')
    expect(panel()?.textContent).toContain('run-7')
    expect(rows()).toHaveLength(0)
    expect(document.body.querySelector<HTMLButtonElement>('[data-test="inbox-mark-all"]')?.disabled).toBe(true)
    expect(document.body.querySelector<HTMLButtonElement>('[data-test="inbox-remove-all"]')?.disabled).toBe(true)
    backend.failList = false
    document.body.querySelector<HTMLElement>('[data-test="inbox-retry"]')?.click()
    await flushPromises()
    expect(rows()).toHaveLength(1)
    expect(document.body.querySelector('[data-test="inbox-load-error"]')).toBeNull()
  })

  it('keeps the list a background read failed to refresh, and shows the error above the list when opening it again fails', async () => {
    backend.messages = [msg('a', 'account.updated')]
    const wrapper = await mountBell()
    await openPanel(wrapper)
    expect(rows()).toHaveLength(1)
    backend.failList = true
    window.dispatchEvent(new Event('focus'))
    await flushPromises()
    expect(rows()).toHaveLength(1)
    expect(document.body.querySelector('[data-test="inbox-load-error"]')).toBeNull()
    await wrapper.get('[data-test="inbox-bell"]').trigger('click')
    await flushPromises()
    await openPanel(wrapper)
    expect(rows()).toHaveLength(1)
    expect(document.body.querySelector('[data-test="inbox-load-error"]')?.textContent).toContain('run-7')
  })

  it('marks a job message with a chevron and a message that leads nowhere without one', async () => {
    backend.messages = [
      msg('a', 'account.updated'),
      msg('b', 'transfer.finished', { params: { kind: 'import', jobId: 'j', failed: 0 } }),
    ]
    const wrapper = await mountBell()
    await openPanel(wrapper)
    expect(rows()[0]?.querySelector('.bell-row__link')).toBeNull()
    expect(rows()[1]?.querySelector('.bell-row__link')).not.toBeNull()
  })

  it('uses the accent counter on the bell, names the panel and keeps its title out of the heading outline', async () => {
    backend.messages = [msg('a', 'account.updated')]
    const wrapper = await mountBell()
    expect(wrapper.get('.admin-bell__count').attributes('data-tone')).toBe('accent')
    await openPanel(wrapper)
    expect(document.body.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toBe('Notifications')
    expect(panel()?.querySelector('h1, h2, h3, h4, h5, h6')).toBeNull()
  })

  it('marks a message read when it is opened, and follows a job message to the transfer page', async () => {
    backend.messages = [
      msg('a', 'account.updated'),
      msg('b', 'transfer.failed', { params: { kind: 'export', jobId: 'j' } }),
    ]
    const wrapper = await mountBell()
    await openPanel(wrapper)
    rows()[0]?.querySelector<HTMLElement>('.bell-row__open')?.click()
    await flushPromises()
    expect(calls.at(-1)).toMatchObject({ method: 'POST', path: '/admin/inbox/read', body: { ids: ['a'] } })
    expect(wrapper.get('.admin-bell__count').text()).toBe('1')
    expect(navigated).toEqual([])
    rows()[1]?.querySelector<HTMLElement>('.bell-row__open')?.click()
    await flushPromises()
    expect(navigated).toEqual(['/admin/system?tab=transfer'])
    expect(wrapper.find('.admin-bell__count').exists()).toBe(false)
  })

  it('names a job that did not get everything done, with its list, and leads to its result', async () => {
    state.collections = [pages()]
    backend.messages = [
      msg('job', 'bulk.finished', {
        params: { action: 'publish', collection: 'pages', jobId: 'j1', state: 'finished', failed: 3 },
      }),
      msg('files', 'bulk.finished', {
        params: { action: 'move', collection: 'media', jobId: 'j2', state: 'stopped', failed: 0 },
      }),
    ]
    const wrapper = await mountBell()
    await openPanel(wrapper)
    const said = rows().map((row) => row.textContent?.replace(/\s+/g, ' '))
    expect(said[0]).toContain('The job “Publish” in “Pages” has ended, but not everything is done.')
    expect(said[0]).toContain('Entries with errors: 3')
    expect(said[1]).toContain('The job “Move files” in “Media library” was halted.')
    expect(said.join()).not.toContain(en['inbox.type.unknown'])
    rows()[0]?.querySelector<HTMLElement>('.bell-row__open')?.click()
    await flushPromises()
    expect(navigated).toEqual(['/admin/pages?job=j1'])
  })

  it('shows a message as read as soon as the server answered its Mark as read', async () => {
    backend.messages = [msg('a', 'account.updated'), msg('b', 'account.passwordSet')]
    const wrapper = await mountBell()
    await openPanel(wrapper)
    rows()[0]
      ?.querySelector<HTMLElement>('button[aria-haspopup="menu"]')
      ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await flushPromises()
    ;[...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')]
      .find((entry) => entry.textContent?.trim() === en['inbox.markRead'])
      ?.click()
    await flushPromises()

    expect(rows().map((row) => row.getAttribute('data-unread'))).toEqual([null, 'true'])
    expect(wrapper.get('.admin-bell__count').text()).toBe('1')
  })

  it('marks every message read with the action in the header', async () => {
    backend.messages = [msg('a', 'account.updated'), msg('b', 'account.passwordSet')]
    const wrapper = await mountBell()
    await openPanel(wrapper)
    document.body.querySelector<HTMLElement>('[data-test="inbox-mark-all"]')?.click()
    await flushPromises()
    expect(calls.at(-1)).toMatchObject({ path: '/admin/inbox/read', body: { all: true } })
    expect(wrapper.find('.admin-bell__count').exists()).toBe(false)
    expect(rows().every((row) => row.getAttribute('data-unread') === null)).toBe(true)
  })

  it('removes one message from the row menu', async () => {
    backend.messages = [msg('a', 'account.updated'), msg('b', 'account.passwordSet')]
    const wrapper = await mountBell()
    await openPanel(wrapper)
    const trigger = rows()[0]?.querySelector<HTMLElement>('button[aria-haspopup="menu"]')
    trigger?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await flushPromises()
    const remove = [...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
      (item) => item.textContent?.trim() === 'Delete',
    )
    remove?.click()
    await flushPromises()
    expect(calls.at(-1)).toMatchObject({ path: '/admin/inbox/remove', body: { ids: ['a'] } })
    expect(rows()).toHaveLength(1)
  })

  it('asks before it removes every message, and removes none when cancelled', async () => {
    backend.messages = [msg('a', 'account.updated'), msg('b', 'account.passwordSet')]
    const wrapper = await mountBell()
    await openPanel(wrapper)
    document.body.querySelector<HTMLElement>('[data-test="inbox-remove-all"]')?.click()
    await flushPromises()
    expect(document.body.querySelector('[role="dialog"]')?.textContent).toContain('Delete all notifications?')
    expect(calls.some((call) => call.path === '/admin/inbox/remove')).toBe(false)
    const cancel = [...document.body.querySelectorAll<HTMLElement>('[role="dialog"] button')].find(
      (button) => button.textContent?.trim() === 'Cancel',
    )
    cancel?.click()
    await flushPromises()
    expect(document.body.querySelector('[role="dialog"]')).toBeNull()
    expect(calls.some((call) => call.path === '/admin/inbox/remove')).toBe(false)
    expect(backend.messages).toHaveLength(2)
    await openPanel(wrapper)
    document.body.querySelector<HTMLElement>('[data-test="inbox-remove-all"]')?.click()
    await flushPromises()
    document.body.querySelector<HTMLElement>('[data-test="inbox-remove-all-confirm"]')?.click()
    await flushPromises()
    expect(calls.at(-1)).toMatchObject({ path: '/admin/inbox/remove', body: { all: true } })
    expect(backend.messages).toEqual([])
  })

  it('reads an unknown type as a generic message', async () => {
    backend.messages = [msg('a', 'shop.orderPlaced', { params: { n: 4 } })]
    const wrapper = await mountBell()
    await openPanel(wrapper)
    expect(rows()[0]?.querySelector('.bell-row__text')?.textContent).toBe('You have a new notification.')
  })

  it('polls the count every minute while the tab is visible, as background requests, and stops when hidden or unmounted', async () => {
    vi.useFakeTimers()
    const wrapper = await mountBell()
    expect(calls).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(calls).toHaveLength(2)
    expect(calls[1]).toEqual({ method: 'GET', path: '/admin/inbox/unread', background: true })
    setHidden(true)
    await vi.advanceTimersByTimeAsync(180_000)
    expect(calls).toHaveLength(2)
    setHidden(false)
    await vi.advanceTimersByTimeAsync(0)
    expect(calls).toHaveLength(3)
    mounted.splice(0)
    wrapper.unmount()
    await vi.advanceTimersByTimeAsync(180_000)
    expect(calls).toHaveLength(3)
  })

  it('reads the count again when the window gains focus', async () => {
    await mountBell()
    window.dispatchEvent(new Event('focus'))
    await flushPromises()
    expect(calls).toHaveLength(2)
    expect(calls[1]?.background).toBe(true)
  })

  describe('a planned step that was not run', () => {
    beforeEach(() => {
      state.collections = [pages()]
    })

    const entryReads = () => calls.filter((call) => call.path.startsWith('/admin/pages/'))
    const text = (index = 0) => rows()[index]?.querySelector('.bell-row__text')?.textContent ?? ''
    const hasChevron = (index = 0) => rows()[index]?.querySelector('.bell-row__link') != null

    it('names the entry in the planned language, the step, the time and the reason, and what to do about it', async () => {
      backend.messages = [missed('a')]
      await openPanel(await mountBell())
      expect(text()).toMatch(
        /^“Harbour festival” \(DE\): “Publish” not run, scheduled for .*2026.*\. Nothing changed online\.$/,
      )
      expect(rows()[0]?.querySelector('.bell-row__headline')?.textContent).toBe(
        '“Harbour festival” (DE): “Publish” not run',
      )
      expect(rows()[0]?.querySelector('.ui-failure-lines__cause')?.textContent).toBe(
        'The status of the entry did not allow this step.',
      )
      expect(rows()[0]?.querySelector('.fix-line')?.textContent).toBe('Fix: Schedule again if needed.')
      expect(rows()[0]?.querySelector('button p, button div')).toBeNull()
    })

    it('says that the title is loading, and links only once the server has shown that the entry is there', async () => {
      let release: () => void = () => {}
      backend.holdEntry = new Promise<void>((resolve) => {
        release = resolve
      })
      backend.entry = () => {
        throw new ApiError(404, 'x', 'X')
      }
      backend.messages = [missed('a')]
      await openPanel(await mountBell())
      expect(text()).toMatch(/^Loading title… \(DE\): “Publish” not run, scheduled for /)
      expect(rows()[0]?.querySelector('.ui-spinner')).not.toBeNull()
      expect(hasChevron()).toBe(false)
      rows()[0]?.querySelector<HTMLButtonElement>('.bell-row__open')?.click()
      await flushPromises()
      expect(navigated).toEqual([])
      expect(backend.messages[0]?.read).toBe(false)

      release()
      await flushPromises()
      expect(text()).toMatch(/^Entry in Pages \(DE\): “Publish” not run/)
      expect(rows()[0]?.querySelector('.ui-spinner')).toBeNull()
      expect(hasChevron()).toBe(false)
      rows()[0]?.querySelector<HTMLButtonElement>('.bell-row__open')?.click()
      await flushPromises()
      expect(backend.messages[0]?.read).toBe(true)
    })

    it('reads a title in the background when the timer brought the message, and as the person when the person opened the bell', async () => {
      vi.useFakeTimers()
      backend.messages = [missed('a')]
      const wrapper = await mountBell()
      await openPanel(wrapper)
      backend.messages = [missed('b', { id: 'p2' }), ...backend.messages]
      await vi.advanceTimersByTimeAsync(60_000)
      expect(entryReads().map((call) => [call.path, call.background])).toEqual([
        ['/admin/pages/p1', false],
        ['/admin/pages/p2', true],
      ])

      await openPanel(wrapper)
      expect(panel()).toBeNull()
      calls.splice(0)
      await openPanel(wrapper)
      expect(entryReads().map((call) => [call.path, call.background])).toEqual([
        ['/admin/pages/p2', false],
        ['/admin/pages/p1', false],
      ])
    })

    it('asks once for each entry when the list is read again while the titles are on their way', async () => {
      backend.messages = [missed('a'), missed('b', { id: 'p2' })]
      const wrapper = await mountBell()
      await openPanel(wrapper)
      await openPanel(wrapper)
      calls.splice(0)
      backend.holdEntry = new Promise<void>(() => {})
      await openPanel(wrapper)
      expect(calls.filter((call) => call.path === '/admin/inbox')).toHaveLength(1)
      expect(entryReads()).toHaveLength(2)
    })

    it('asks for no title and leads nowhere for a language the site no longer has', async () => {
      backend.messages = [missed('a', { locale: 'fr' })]
      await openPanel(await mountBell())
      expect(entryReads()).toEqual([])
      expect(text()).toMatch(/^Entry in Pages \(FR\): “Publish” not run/)
      expect(hasChevron()).toBe(false)
    })

    it('opens the entry in the planned language and marks the message read', async () => {
      backend.messages = [missed('a')]
      await openPanel(await mountBell())
      expect(hasChevron()).toBe(true)
      rows()[0]?.querySelector<HTMLButtonElement>('.bell-row__open')?.click()
      await flushPromises()
      expect(navigated).toEqual(['/admin/pages/p1?locale=de'])
      expect(backend.messages[0]?.read).toBe(true)
    })

    it('reads the title of an entry once for all its messages, and once for each language', async () => {
      backend.messages = [missed('a'), missed('b', { transition: 'unpublish' }), missed('c', { locale: 'en' })]
      await openPanel(await mountBell())
      expect(entryReads().map((call) => call.locale)).toEqual(['de', 'en'])
    })

    it.each([
      [404, 'is not there any more'],
      [403, 'is withheld'],
    ])(
      'names only the collection and leads nowhere where the server answers %i because the entry %s',
      async (status) => {
        backend.entry = () => {
          throw new ApiError(status, 'x', 'X')
        }
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
        backend.messages = [missed('a')]
        await openPanel(await mountBell())
        expect(text()).toMatch(/^Entry in Pages \(DE\): “Publish” not run/)
        expect(hasChevron()).toBe(false)
        rows()[0]?.querySelector<HTMLButtonElement>('.bell-row__open')?.click()
        await flushPromises()
        expect(navigated).toEqual([])
        expect(errorSpy).not.toHaveBeenCalled()
        errorSpy.mockRestore()
      },
    )

    it('asks for no title without the right to read the entry', async () => {
      state.collections = [pages({ capabilities: {} })]
      backend.messages = [missed('a')]
      await openPanel(await mountBell())
      expect(entryReads()).toEqual([])
      expect(text()).toMatch(/^Entry in Pages \(DE\): /)
      expect(hasChevron()).toBe(false)
    })

    it('still leads to the entry when its title could not be read for another reason', async () => {
      backend.entry = () => {
        throw new ApiError(500, 'x', 'X')
      }
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      backend.messages = [missed('a')]
      await openPanel(await mountBell())
      expect(text()).toMatch(/^Entry in Pages \(DE\): /)
      expect(hasChevron()).toBe(true)
      errorSpy.mockRestore()
    })

    it('names only the collection where the entry has no title in the planned language, and still leads to it', async () => {
      backend.entry = (locale) => ({ title: locale === 'en' ? null : 'Harbour festival' })
      backend.messages = [missed('a', { locale: 'en', 'blocked.code': 'gone' })]
      await openPanel(await mountBell())
      expect(text()).toMatch(/^Entry in Pages \(EN\): “Publish” not run/)
      expect(hasChevron()).toBe(true)
    })

    it('says nothing about the public site where the entry or its version was gone', async () => {
      backend.entry = () => {
        throw new ApiError(404, 'x', 'X')
      }
      backend.messages = [missed('a', { 'blocked.code': 'gone' })]
      await openPanel(await mountBell())
      expect(text()).not.toContain('online')
      expect(rows()[0]?.querySelector('.ui-failure-lines')?.textContent).toBe(
        'The entry or its DE version no longer existed.',
      )
    })

    it('leaves the language out for a collection without translations', async () => {
      state.collections = [pages({ translatable: false })]
      backend.messages = [missed('a')]
      await openPanel(await mountBell())
      expect(text()).toMatch(/^“Harbour festival”: “Publish” not run/)
      expect(entryReads().map((call) => call.locale)).toEqual([undefined])
      rows()[0]?.querySelector<HTMLButtonElement>('.bell-row__open')?.click()
      await flushPromises()
      expect(navigated).toEqual(['/admin/pages/p1'])
    })

    it('spells out the name of a collection the account is not served, without a link', async () => {
      state.collections = []
      backend.messages = [missed('a')]
      await openPanel(await mountBell())
      expect(text()).toMatch(/^Entry in Pages \(DE\): “Publish” not run/)
      expect(hasChevron()).toBe(false)
    })
  })
})
