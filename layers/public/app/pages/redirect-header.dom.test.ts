import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import SitePage from './[...slug].vue'

const { setHeader } = vi.hoisted(() => ({ setHeader: vi.fn() }))

mockNuxtImport('useRequestEvent', () => () => ({ node: { res: { setHeader } } }))

describe('the answer to a redirected address', () => {
  const unregisterAll: (() => void)[] = []

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    setHeader.mockClear()
    clearNuxtData()
  })

  async function open(path: string, redirect: Record<string, unknown>): Promise<void> {
    unregisterAll.push(registerEndpoint(`/api/site${path}`, { method: 'GET', handler: () => ({ redirect }) }))
    unregisterAll.push(
      registerEndpoint('/api/settings', { method: 'GET', handler: () => ({ id: 's1', title: 'Site' }) }),
    )
    await mountSuspended(SitePage, { route: path })
  }

  it('says how long a browser may keep a redirect with maxAge', async () => {
    await open('/alt', { to: '/neu', status: 301, maxAge: 3600 })

    expect(setHeader).toHaveBeenCalledExactlyOnceWith('cache-control', 'private, max-age=3600')
  })

  it('carries no Cache-Control for a redirect without maxAge', async () => {
    await open('/regel', { to: '/ziel', status: 301 })

    expect(setHeader).not.toHaveBeenCalled()
  })
})
