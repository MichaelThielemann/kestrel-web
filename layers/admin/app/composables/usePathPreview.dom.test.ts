import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import { fullAccessCapabilities, fullAccessSchema } from '../actions/__fixtures__/fake-deps'
import { capabilityResolver } from '../utils/capabilities'
import type { ApiRoute } from '../utils/capabilities'
import { usePathPreview } from './usePathPreview'

const PREVIEW = { path: '/team', reachable: true, reason: null, conflict: null, shadows: [], exposesParentSlug: null }
const MATCH = { matches: [{ path: '/team', rule: { row: 1, from: '/team', to: '/crew', status: 301 } }], skippedRules: [] }

function setup(match: boolean) {
  const api = vi.fn(<T>(route: ApiRoute): Promise<T> => Promise.resolve(boundaryCast<T>(route.path.endsWith('/match') ? MATCH : PREVIEW, 'json')))
  const capabilities = match
    ? fullAccessCapabilities
    : capabilityResolver({ ...fullAccessSchema, capabilities: Object.fromEntries(Object.entries(fullAccessSchema.capabilities).filter(([name]) => name !== 'matchRedirects')) })
  let state!: ReturnType<typeof usePathPreview>
  const Probe = defineComponent({
    setup() {
      state = usePathPreview({ api, capabilities }, { collection: 'pages', id: 'x', locale: () => 'en', slug: () => 'team', parent: () => null, live: () => true })
      return () => h('div')
    },
  })
  return { api, probe: () => mountSuspended(Probe), state: () => state }
}

describe('usePathPreview covering rule', () => {
  afterEach(() => { vi.useRealTimers() })

  it('names the stored rule that covers the previewed path', async () => {
    vi.useFakeTimers()
    const s = setup(true)
    await s.probe()
    await vi.advanceTimersByTimeAsync(400)
    expect(s.state().covering.value).toEqual({ from: '/team', to: '/crew' })
    expect(s.api).toHaveBeenCalledWith(expect.objectContaining<Partial<ApiRoute>>({ path: '/admin/redirects/match' }), { body: { paths: ['/team'] } })
  })

  it('does not ask the rules without the match pipeline', async () => {
    vi.useFakeTimers()
    const s = setup(false)
    await s.probe()
    await vi.advanceTimersByTimeAsync(400)
    expect(s.state().covering.value).toBeNull()
    expect(s.state().preview.value?.path).toBe('/team')
    expect(s.api).toHaveBeenCalledTimes(1)
  })
})
