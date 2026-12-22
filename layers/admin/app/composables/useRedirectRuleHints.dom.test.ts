import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import { fullAccessCapabilities, fullAccessSchema } from '../actions/__fixtures__/fake-deps'
import type { ApiRequestOptions } from '../actions/types'
import { capabilityResolver } from '../utils/capabilities'
import type { ApiRoute } from '../utils/capabilities'
import { useRedirectRuleHints } from './useRedirectRuleHints'

const tree = [{ id: 'a', label: 'About', parent: null, paths: { en: '/about' }, live: { en: true } }]

function matchAnswer(body: Record<string, unknown> | FormData | undefined) {
  const paths = body instanceof FormData ? [] : boundaryCast<string[]>(Array.isArray(body?.paths) ? body.paths : [], 'json')
  const rules = body instanceof FormData ? [] : boundaryCast<unknown[]>(Array.isArray(body?.rules) ? body.rules : [], 'json')
  const from = rules.map((rule) => boundaryCast<{ from?: string }>(rule, 'json').from)
  return { matches: paths.map((path) => ({ path, rule: from.includes(path) ? { row: 1, from: path, to: '/x', status: 301 } : null })), skippedRules: [] }
}

function setup(options: { match?: boolean } = {}) {
  const calls: { route: ApiRoute, body?: unknown }[] = []
  function api<T>(route: ApiRoute, init?: ApiRequestOptions): Promise<T> {
    calls.push({ route, body: init?.body })
    return Promise.resolve(boundaryCast<T>(route.path.endsWith('/match') ? matchAnswer(init?.body) : tree, 'json'))
  }
  const deps = { api, capabilities: options.match === false ? withoutMatch() : fullAccessCapabilities, t: (key: string) => key }
  const rules = ref<unknown>([])
  let notes!: ReturnType<typeof useRedirectRuleHints>
  const Probe = defineComponent({
    setup() {
      notes = useRedirectRuleHints(deps, () => rules.value, () => 'en')
      return () => h('div')
    },
  })
  return { calls, rules, probe: () => mountSuspended(Probe), notes: () => notes }
}

function withoutMatch() {
  return capabilityResolver({ ...fullAccessSchema, capabilities: Object.fromEntries(Object.entries(fullAccessSchema.capabilities).filter(([name]) => name !== 'matchRedirects')) })
}

describe('useRedirectRuleHints', () => {
  afterEach(() => { vi.useRealTimers() })

  it('asks the match pipeline once, debounced, with the rules as the form holds them', async () => {
    vi.useFakeTimers()
    const s = setup()
    await s.probe()
    s.rules.value = [{ from: '/ab', to: '/x', status: '301' }]
    s.rules.value = [{ from: '/about', to: '/x', status: '301' }]
    await vi.advanceTimersByTimeAsync(700)
    const matchCalls = s.calls.filter((c) => c.route.path.endsWith('/match'))
    expect(matchCalls).toHaveLength(1)
    expect(matchCalls[0]?.body).toEqual({ paths: ['/about'], rules: [{ from: '/about', to: '/x', status: '301' }] })
    expect(s.notes().value.rules?.[0]?.text).toBe('redirects.rule.coversPage')
  })

  it('asks nothing without the match pipeline', async () => {
    vi.useFakeTimers()
    const s = setup({ match: false })
    await s.probe()
    s.rules.value = [{ from: '/about', to: '/x', status: '301' }]
    await vi.advanceTimersByTimeAsync(700)
    expect(s.calls).toHaveLength(0)
    expect(s.notes().value).toEqual({})
  })
})
