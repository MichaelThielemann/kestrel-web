import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import { fullAccessCapabilities, fullAccessSchema } from '../actions/__fixtures__/fake-deps'
import { capabilityResolver } from '../utils/capabilities'
import type { ApiRoute } from '../utils/capabilities'
import type { ApiRequestOptions } from '../actions/types'
import { usePathPreview } from './usePathPreview'

const PREVIEW = { path: '/team', reachable: true, reason: null, conflict: null, shadows: [], exposesParentSlug: null }
const MATCH = { matches: [{ path: '/team', rule: { row: 1, from: '/team', to: '/crew', status: 301 } }], skippedRules: [] }

function setup(match: boolean, slug = 'team') {
  const calls: { route: ApiRoute, body?: unknown }[] = []
  function api<T>(route: ApiRoute, init?: ApiRequestOptions): Promise<T> {
    calls.push({ route, body: init?.body })
    return Promise.resolve(boundaryCast<T>(route.path.endsWith('/match') ? MATCH : PREVIEW, 'json'))
  }
  const capabilities = match
    ? fullAccessCapabilities
    : capabilityResolver({ ...fullAccessSchema, capabilities: Object.fromEntries(Object.entries(fullAccessSchema.capabilities).filter(([name]) => name !== 'matchRedirects')) })
  let state!: ReturnType<typeof usePathPreview>
  const Probe = defineComponent({
    setup() {
      state = usePathPreview({ api, capabilities }, { collection: 'pages', id: 'x', locale: () => 'en', slug: () => slug, parent: () => null, live: () => true })
      return () => h('div')
    },
  })
  return { calls, probe: () => mountSuspended(Probe), state: () => state }
}

describe('usePathPreview covering rule', () => {
  afterEach(() => { vi.useRealTimers() })

  it('names the stored rule that covers the previewed path', async () => {
    vi.useFakeTimers()
    const s = setup(true)
    await s.probe()
    await vi.advanceTimersByTimeAsync(400)
    expect(s.state().covering.value).toEqual({ from: '/team', to: '/crew' })
    expect(s.calls.filter((c) => c.route.path === '/admin/redirects/match').map((c) => c.body)).toEqual([{ paths: ['/team'] }])
  })

  it('asks for no preview of an address above its bound', async () => {
    vi.useFakeTimers()
    const s = setup(true, 'a'.repeat(256))
    await s.probe()
    await vi.advanceTimersByTimeAsync(400)
    expect(s.calls).toHaveLength(0)
  })

  it('does not ask the rules without the match pipeline', async () => {
    vi.useFakeTimers()
    const s = setup(false)
    await s.probe()
    await vi.advanceTimersByTimeAsync(400)
    expect(s.state().covering.value).toBeNull()
    expect(s.state().preview.value?.path).toBe('/team')
    expect(s.calls).toHaveLength(1)
  })
})
