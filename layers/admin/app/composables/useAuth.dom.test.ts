import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { setResponseStatus } from 'h3'
import { defineComponent, h } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AdminSchema } from '#kestrel-admin/types/api'
import { useAuth } from './useAuth'
import { useToast } from './useToast'
import { plainText } from '../utils/display-text'
import { useSchema } from './useSchema'
import { useAccountChange } from './useAccountChange'

const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: [],
  capabilities: {},
}

const Probe = defineComponent({
  setup() {
    const auth = useAuth()
    return { auth }
  },
  render() {
    return h('span')
  },
})

const { reload } = vi.hoisted(() => ({ reload: vi.fn() }))
mockNuxtImport('reloadNuxtApp', () => reload)

describe('useAuth login', () => {
  const unregisterAll: (() => void)[] = []

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useSchema().clear()
  })

  it("clears the previous session's schema before authenticating", async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    await useSchema().load()
    expect(useSchema().schema.value).not.toBeNull()

    unregisterAll.push(
      registerEndpoint('/api/login', {
        method: 'POST',
        handler: () => ({ token: 't1', identity: { id: 'u1', claims: { username: 'ada', roles: ['admin'] } } }),
      }),
    )

    const wrapper = await mountSuspended(Probe)
    await wrapper.vm.auth.login('ada', 'secret')

    expect(useSchema().schema.value).toBeNull()
    wrapper.unmount()
  })

  it('asks to load the page again after the session turns out to belong to another user', async () => {
    unregisterAll.push(
      registerEndpoint('/api/login', {
        method: 'POST',
        handler: () => ({ token: 't1', identity: { id: 'u1', claims: { username: 'ada', roles: ['admin'] } } }),
      }),
    )
    let schemaRequests = 0
    let meIdentity = { id: 'u1', claims: { username: 'ada', roles: ['admin'] } }
    unregisterAll.push(
      registerEndpoint('/api/admin/schema', {
        method: 'GET',
        handler: () => {
          schemaRequests += 1
          return schema
        },
      }),
    )
    unregisterAll.push(registerEndpoint('/api/me', { method: 'GET', handler: () => meIdentity }))

    const wrapper = await mountSuspended(Probe)
    await wrapper.vm.auth.login('ada', 'secret')
    await useSchema().load()
    expect(schemaRequests).toBe(1)
    expect(useSchema().schema.value).not.toBeNull()

    meIdentity = { id: 'u2', claims: { username: 'berta', roles: ['editor'] } }
    await wrapper.vm.auth.checkSession()

    expect(reload).not.toHaveBeenCalled()
    expect(useAccountChange().pending.value?.open).toBe(true)
    expect(wrapper.vm.auth.identity.value?.id).toBe('u1')
    expect(schemaRequests).toBe(1)
    wrapper.unmount()
  })

  it('does not end a session while it cannot ask whose it is', async () => {
    let logouts = 0
    unregisterAll.push(
      registerEndpoint('/api/login', {
        method: 'POST',
        handler: () => ({ token: 't1', identity: { id: 'u1', claims: { username: 'ada', roles: ['admin'] } } }),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/me', {
        method: 'GET',
        handler: (event) => {
          setResponseStatus(event, 500)
          return { error: 'down', code: 'INTERNAL', retryable: false }
        },
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/logout', {
        method: 'POST',
        handler: () => {
          logouts += 1
          return {}
        },
      }),
    )

    const wrapper = await mountSuspended(Probe)
    await wrapper.vm.auth.login('ada', 'secret')
    localStorage.setItem('kestrel-admin-account:/', 'u2')
    await wrapper.vm.auth.logout()

    expect(logouts).toBe(0)
    expect(
      useToast()
        .items.map((toast) => plainText(toast.message))
        .join(),
    ).toContain('did not say who is signed in')
    localStorage.clear()
    wrapper.unmount()
  })
})
