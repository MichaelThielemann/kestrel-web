import { computed, onMounted, onUnmounted, type Ref } from 'vue'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useT } from '#kestrel-admin/composables/useT'
import { apiErrorDisplay, outcomeWords } from '#kestrel-admin/utils/api-failure'
import type { DisplayText } from '../utils/display-text'
import { INBOX_PAGE_LIMIT, type InboxMessage, type InboxPage } from '../utils/inbox'

const POLL_MS = 60_000

export type InboxStatus = 'idle' | 'loading' | 'ready' | 'error'

interface Changed {
  unread: number
}

function inboxState() {
  return {
    unread: useState<number>('kestrel-admin-inbox-unread', () => 0),
    items: useState<InboxMessage[]>('kestrel-admin-inbox-items', () => []),
    status: useState<InboxStatus>('kestrel-admin-inbox-status', () => 'idle'),
    total: useState<number>('kestrel-admin-inbox-total', () => 0),
    loadingMore: useState<boolean>('kestrel-admin-inbox-loading-more', () => false),
    failure: useState<DisplayText | null>('kestrel-admin-inbox-failure', () => null),
    actionFailure: useState<DisplayText | null>('kestrel-admin-inbox-action-failure', () => null),
    sequence: useState<number>('kestrel-admin-inbox-seq', () => 0),
    applied: useState<number>('kestrel-admin-inbox-applied', () => 0),
    account: useState<number>('kestrel-admin-inbox-account', () => 0),
    inBackground: useState<boolean>('kestrel-admin-inbox-in-background', () => false),
  }
}

/** Called on login/logout/identity change: forgets the messages and drops every answer still on its way. */
export function clearInboxState(): void {
  const state = inboxState()
  state.account.value += 1
  state.applied.value = ++state.sequence.value
  state.unread.value = 0
  state.items.value = []
  state.status.value = 'idle'
  state.total.value = 0
  state.loadingMore.value = false
  state.failure.value = null
  state.actionFailure.value = null
  state.inBackground.value = false
}

/**
 * The signed-in user's messages for the bell. The unread count is shared by every caller and read when the admin
 * loads, when the window gains focus or the tab becomes visible again, and every 60 seconds while the tab is
 * visible; those reads are background requests, so they do not keep an idle session alive. With `open` set, the
 * same triggers reload the list instead of only the count. A failed background read keeps what was shown; a failed
 * read of the list and a failed change are kept as texts that carry the error id. The list comes in pages;
 * `loadMore` appends the next one. A reload the person asks for keeps as many messages as were loaded, a background
 * reload reads only the first page and keeps the pages loaded after it. Without the `inboxMessages` capability
 * nothing is requested. `inBackground` tells whether the shown messages last came by a background read, so that what
 * is read because of them can be one too. The timer and the listeners end with the component.
 */
export function useInbox(open: Ref<boolean>) {
  const api = useAdminApi()
  const { t } = useT()
  const capabilities = useCapabilities()
  const available = computed(() => capabilities.has('inboxMessages'))
  const {
    unread,
    items,
    status,
    total,
    loadingMore,
    failure,
    actionFailure,
    sequence,
    applied,
    account,
    inBackground,
  } = inboxState()

  let timer: ReturnType<typeof setTimeout> | null = null
  let disposed = false
  let inFlight: Promise<void> | null = null
  let removeListeners: (() => void) | null = null

  async function readCount(background: boolean): Promise<void> {
    const seq = ++sequence.value
    try {
      const answer = await api<Changed>(capabilities.route('inboxUnread'), { background })
      if (seq < applied.value) return
      applied.value = seq
      unread.value = answer.unread
    } catch {
      return
    }
  }

  function mergeFirstPage(first: InboxMessage[], previous: InboxMessage[]): InboxMessage[] {
    if (first.length < INBOX_PAGE_LIMIT) return first
    const oldest = first.at(-1)?.createdAt ?? 0
    const have = new Set(first.map((message) => message.id))
    return [...first, ...previous.filter((message) => !have.has(message.id) && message.createdAt <= oldest)]
  }

  function readPage(offset: number, background: boolean): Promise<InboxPage> {
    return api<InboxPage>(capabilities.route('inboxMessages'), {
      query: { limit: INBOX_PAGE_LIMIT, offset },
      background,
    })
  }

  async function readList(background: boolean): Promise<void> {
    const seq = ++sequence.value
    const keep = background ? INBOX_PAGE_LIMIT : Math.max(items.value.length, INBOX_PAGE_LIMIT)
    if (!background || status.value !== 'ready') status.value = 'loading'
    if (!background) inBackground.value = false
    try {
      let page = await readPage(0, background)
      const loaded = [...page.items]
      while (loaded.length < keep && loaded.length < page.total && page.items.length > 0) {
        page = await readPage(loaded.length, background)
        loaded.push(...page.items)
      }
      if (seq < applied.value) return
      applied.value = seq
      inBackground.value = background
      items.value = background ? mergeFirstPage(loaded, items.value) : loaded
      total.value = page.total
      unread.value = page.unread
      status.value = 'ready'
      failure.value = null
    } catch (e) {
      if (seq < applied.value) return
      if (items.value.length > 0 && background) {
        status.value = 'ready'
        return
      }
      status.value = 'error'
      failure.value = apiErrorDisplay(t, e, t('inbox.loadError'))
    }
  }

  async function loadMore(): Promise<void> {
    if (!available.value || loadingMore.value || items.value.length >= total.value) return
    const seq = ++sequence.value
    const asked = account.value
    loadingMore.value = true
    actionFailure.value = null
    try {
      const page = await readPage(items.value.length, false)
      if (seq < applied.value) return
      applied.value = seq
      const have = new Set(items.value.map((message) => message.id))
      inBackground.value = false
      items.value = [...items.value, ...page.items.filter((message) => !have.has(message.id))]
      total.value = page.total
      unread.value = page.unread
    } catch (e) {
      if (account.value === asked) actionFailure.value = apiErrorDisplay(t, e, t('inbox.loadError'))
    } finally {
      if (account.value === asked) loadingMore.value = false
    }
  }

  function refresh(background = false): Promise<void> {
    if (!available.value) return Promise.resolve()
    return open.value ? readList(background) : readCount(background)
  }

  function clearTimer(): void {
    if (timer === null) return
    clearTimeout(timer)
    timer = null
  }

  function schedule(): void {
    clearTimer()
    if (disposed || document.hidden) return
    timer = setTimeout(() => {
      void tick()
    }, POLL_MS)
  }

  async function tick(): Promise<void> {
    clearTimer()
    inFlight ??= refresh(true).finally(() => {
      inFlight = null
    })
    await inFlight
    schedule()
  }

  async function act(run: () => Promise<Changed>, apply: () => void): Promise<boolean> {
    actionFailure.value = null
    const asked = account.value
    try {
      const answer = await run()
      if (account.value !== asked) return false
      apply()
      unread.value = answer.unread
      return true
    } catch (e) {
      if (account.value !== asked) return false
      const shown = apiErrorDisplay(t, e, t('inbox.actionFailed'), outcomeWords(t, 'inbox'))
      await readList(false)
      if (account.value === asked) actionFailure.value = shown
      return false
    }
  }

  function markRead(ids: string[]): Promise<boolean> {
    const chosen = new Set(ids)
    return act(
      () => api<Changed>(capabilities.route('markInboxRead'), { body: { ids: [...chosen] } }),
      () => {
        items.value = items.value.map((message) => (chosen.has(message.id) ? { ...message, read: true } : message))
      },
    )
  }

  function markAllRead(): Promise<boolean> {
    return act(
      () => api<Changed>(capabilities.route('markInboxRead'), { body: { all: true } }),
      () => {
        items.value = items.value.map((message) => ({ ...message, read: true }))
      },
    )
  }

  function remove(ids: string[]): Promise<boolean> {
    const chosen = new Set(ids)
    return act(
      () => api<Changed>(capabilities.route('removeInboxMessages'), { body: { ids: [...chosen] } }),
      () => {
        const kept = items.value.filter((message) => !chosen.has(message.id))
        total.value = Math.max(kept.length, total.value - (items.value.length - kept.length))
        items.value = kept
      },
    )
  }

  function removeAll(): Promise<boolean> {
    return act(
      () => api<Changed>(capabilities.route('removeInboxMessages'), { body: { all: true } }),
      () => {
        items.value = []
        total.value = 0
      },
    )
  }

  function load(): Promise<void> {
    actionFailure.value = null
    return available.value ? readList(false) : Promise.resolve()
  }

  onMounted(() => {
    if (!available.value) return
    const onVisibility = () => {
      if (document.hidden) clearTimer()
      else void tick()
    }
    const onFocus = () => {
      void refresh(true)
    }
    document.addEventListener('visibilitychange', onVisibility, { passive: true })
    window.addEventListener('focus', onFocus, { passive: true })
    removeListeners = () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('focus', onFocus)
    }
    void readCount(false).then(schedule)
  })

  onUnmounted(() => {
    disposed = true
    clearTimer()
    removeListeners?.()
    removeListeners = null
  })

  return {
    available,
    unread,
    items,
    inBackground,
    total,
    loadingMore,
    status,
    failure,
    actionFailure,
    load,
    loadMore,
    markRead,
    markAllRead,
    remove,
    removeAll,
  }
}
