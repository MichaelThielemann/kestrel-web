import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { setResponseStatus } from 'h3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import type { AdminSchema } from '#kestrel-admin/types/api'
import type { InboxMessage } from '../utils/inbox'
import { useAuth } from './useAuth'
import { useInbox } from './useInbox'
import { useSchema } from './useSchema'

const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: [],
  capabilities: {
    inboxMessages: { method: 'GET', path: '/admin/inbox' },
    inboxUnread: { method: 'GET', path: '/admin/inbox/unread' },
    markInboxRead: { method: 'POST', path: '/admin/inbox/read' },
  },
}

const message = (id: string): InboxMessage => ({ id, type: 'account.updated', params: {}, read: false, createdAt: 1 })

const unregister: (() => void)[] = []
let down = false
let held: Promise<void> | null = null
let release: () => void = () => {}
let asked = 0

beforeEach(async () => {
  down = false
  held = null
  asked = 0
  unregister.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
  unregister.push(registerEndpoint('/api/logout', { method: 'POST', handler: () => ({}) }))
  unregister.push(
    registerEndpoint('/api/login', { method: 'POST', handler: () => ({ identity: { id: 'b', claims: {} } }) }),
  )
  const answer = (body: unknown) => async (event: Parameters<typeof setResponseStatus>[0]) => {
    asked += 1
    const failing = down
    await held
    if (failing) {
      setResponseStatus(event, 500)
      return { error: 'boom', code: 'INTERNAL' }
    }
    return body
  }
  unregister.push(
    registerEndpoint('/api/admin/inbox', {
      method: 'GET',
      handler: answer({ items: [message('of-a')], total: 1, unread: 1 }),
    }),
  )
  unregister.push(registerEndpoint('/api/admin/inbox/unread', { method: 'GET', handler: answer({ unread: 1 }) }))
  unregister.push(registerEndpoint('/api/admin/inbox/read', { method: 'POST', handler: answer({ unread: 7 }) }))
  await useSchema().load()
})

afterEach(() => {
  unregister.splice(0).forEach((stop) => stop())
  useAuth().reset()
})

async function mountInbox(open = false) {
  let api: ReturnType<typeof useInbox> | undefined
  const shown = ref(open)
  const wrapper = await mountSuspended(
    defineComponent({
      setup() {
        api = useInbox(shown)
        return () => h('div')
      },
    }),
  )
  if (!api) throw new Error('expected the composable to run during setup')
  return { wrapper, api }
}

async function loaded() {
  const inbox = await mountInbox()
  await inbox.api.load()
  expect(inbox.api.items.value).toHaveLength(1)
  return inbox
}

function empty(api: ReturnType<typeof useInbox>) {
  expect(api.items.value).toEqual([])
  expect(api.unread.value).toBe(0)
  expect(api.total.value).toBe(0)
}

const hold = () => {
  held = new Promise<void>((resolve) => {
    release = resolve
  })
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 50))

describe('useInbox across accounts', () => {
  it('forgets the messages on sign-out', async () => {
    const { wrapper, api } = await loaded()
    useAuth().reset()
    empty(api)
    wrapper.unmount()
  })

  it('forgets the messages when somebody else signs in', async () => {
    const { wrapper, api } = await loaded()
    await useAuth().login('b', 'secret')
    empty(api)
    wrapper.unmount()
  })

  it('shows nothing of the account before when the next load fails', async () => {
    const { wrapper, api } = await loaded()
    await useAuth().login('b', 'secret')
    await useSchema().load()
    down = true
    await api.load()

    empty(api)
    expect(api.status.value).toBe('error')
    wrapper.unmount()
  })

  it.each([
    ['list', (api: ReturnType<typeof useInbox>) => api.load()],
    [
      'failed list',
      (api: ReturnType<typeof useInbox>) => {
        down = true
        return api.load()
      },
    ],
    [
      'next page',
      (api: ReturnType<typeof useInbox>) => {
        api.total.value = 2
        return api.loadMore()
      },
    ],
    [
      'failed next page',
      (api: ReturnType<typeof useInbox>) => {
        down = true
        api.total.value = 2
        return api.loadMore()
      },
    ],
    ['change', (api: ReturnType<typeof useInbox>) => api.markAllRead()],
    [
      'failed change',
      (api: ReturnType<typeof useInbox>) => {
        down = true
        return api.markAllRead()
      },
    ],
  ])('drops a late answer of the account before: %s', async (_what, start) => {
    const { wrapper, api } = await loaded()
    hold()
    const before = asked
    const pending = start(api)
    await vi.waitFor(() => expect(asked).toBeGreaterThan(before))
    useAuth().reset()
    release()
    await pending
    await settle()

    empty(api)
    expect(api.failure.value).toBeNull()
    expect(api.actionFailure.value).toBeNull()
    expect(api.status.value).toBe('idle')
    wrapper.unmount()
  })
})
