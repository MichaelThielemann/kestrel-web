import { computed, onMounted, onUnmounted, type Ref } from 'vue'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useT } from '#kestrel-admin/composables/useT'
import { apiErrorDisplay } from '#kestrel-admin/utils/api-failure'
import type { DisplayText } from '../utils/display-text'
import { INBOX_PAGE_LIMIT, type InboxMessage, type InboxPage } from '../utils/inbox'

const POLL_MS = 60_000

export type InboxStatus = 'idle' | 'loading' | 'ready' | 'error'

interface Changed { unread: number }

/**
 * The signed-in user's messages for the bell. The unread count is shared by every caller and read when the admin
 * loads, when the window gains focus or the tab becomes visible again, and every 60 seconds while the tab is
 * visible; those reads are background requests, so they do not keep an idle session alive. With `open` set, the
 * same triggers reload the list instead of only the count. A failed background read keeps what was shown; a failed
 * read of the list and a failed change are kept as texts that carry the error id. The list comes in pages;
 * `loadMore` appends the next one. A reload the person asks for keeps as many messages as were loaded, a background
 * reload reads only the first page and keeps the pages loaded after it. Without the `inboxMessages` capability
 * nothing is requested. The timer and the listeners end with the component.
 */
export function useInbox(open: Ref<boolean>) {
  const api = useAdminApi()
  const { t } = useT()
  const capabilities = useCapabilities()
  const available = computed(() => capabilities.has('inboxMessages'))
  const unread = useState<number>('kestrel-admin-inbox-unread', () => 0)
  const items = useState<InboxMessage[]>('kestrel-admin-inbox-items', () => [])
  const status = useState<InboxStatus>('kestrel-admin-inbox-status', () => 'idle')
  const total = useState<number>('kestrel-admin-inbox-total', () => 0)
  const loadingMore = useState<boolean>('kestrel-admin-inbox-loading-more', () => false)
  const failure = useState<DisplayText | null>('kestrel-admin-inbox-failure', () => null)
  const actionFailure = useState<DisplayText | null>('kestrel-admin-inbox-action-failure', () => null)
  const sequence = useState<number>('kestrel-admin-inbox-seq', () => 0)
  const applied = useState<number>('kestrel-admin-inbox-applied', () => 0)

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
    return api<InboxPage>(capabilities.route('inboxMessages'), { query: { limit: INBOX_PAGE_LIMIT, offset }, background })
  }

  async function readList(background: boolean): Promise<void> {
    const seq = ++sequence.value
    const keep = background ? INBOX_PAGE_LIMIT : Math.max(items.value.length, INBOX_PAGE_LIMIT)
    if (!background || status.value !== 'ready') status.value = 'loading'
    try {
      let page = await readPage(0, background)
      const loaded = [...page.items]
      while (loaded.length < keep && loaded.length < page.total && page.items.length > 0) {
        page = await readPage(loaded.length, background)
        loaded.push(...page.items)
      }
      if (seq < applied.value) return
      applied.value = seq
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
    loadingMore.value = true
    actionFailure.value = null
    try {
      const page = await readPage(items.value.length, false)
      if (seq < applied.value) return
      applied.value = seq
      const have = new Set(items.value.map((message) => message.id))
      items.value = [...items.value, ...page.items.filter((message) => !have.has(message.id))]
      total.value = page.total
      unread.value = page.unread
    } catch (e) {
      actionFailure.value = apiErrorDisplay(t, e, t('inbox.loadError'))
    } finally {
      loadingMore.value = false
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
    timer = setTimeout(() => { void tick() }, POLL_MS)
  }

  async function tick(): Promise<void> {
    clearTimer()
    inFlight ??= refresh(true).finally(() => { inFlight = null })
    await inFlight
    schedule()
  }

  async function act(run: () => Promise<Changed>, apply: () => void): Promise<boolean> {
    actionFailure.value = null
    try {
      const answer = await run()
      apply()
      unread.value = answer.unread
      return true
    } catch (e) {
      const shown = apiErrorDisplay(t, e, t('inbox.actionFailed'))
      await readList(false)
      actionFailure.value = shown
      return false
    }
  }

  function markRead(ids: string[]): Promise<boolean> {
    const chosen = new Set(ids)
    return act(
      () => api<Changed>(capabilities.route('markInboxRead'), { body: { ids: [...chosen] } }),
      () => { items.value = items.value.map((message) => (chosen.has(message.id) ? { ...message, read: true } : message)) },
    )
  }

  function markAllRead(): Promise<boolean> {
    return act(
      () => api<Changed>(capabilities.route('markInboxRead'), { body: { all: true } }),
      () => { items.value = items.value.map((message) => ({ ...message, read: true })) },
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
    const onFocus = () => { void refresh(true) }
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

  return { available, unread, items, total, loadingMore, status, failure, actionFailure, load, loadMore, markRead, markAllRead, remove, removeAll }
}
