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
  const paths =
    body instanceof FormData ? [] : boundaryCast<string[]>(Array.isArray(body?.paths) ? body.paths : [], 'json')
  const rules =
    body instanceof FormData ? [] : boundaryCast<unknown[]>(Array.isArray(body?.moves) ? body.moves : [], 'json')
  const from = rules.map((rule) => boundaryCast<{ from?: string }>(rule, 'json').from)
  return {
    matches: paths.map((path) => ({
      path,
      rule: from.includes(path) ? { row: 1, from: path, to: '/x', status: 301 } : null,
    })),
    skippedRules: [],
  }
}

function setup(options: { match?: boolean } = {}) {
  const calls: { route: ApiRoute; body?: unknown }[] = []
  function api<T>(route: ApiRoute, init?: ApiRequestOptions): Promise<T> {
    calls.push({ route, body: init?.body })
    return Promise.resolve(boundaryCast<T>(route.path.endsWith('/match') ? matchAnswer(init?.body) : tree, 'json'))
  }
  const deps = {
    api,
    capabilities: options.match === false ? withoutMatch() : fullAccessCapabilities,
    t: (key: string) => key,
  }
  const rules = ref<unknown>([])
  let notes!: ReturnType<typeof useRedirectRuleHints>
  const Probe = defineComponent({
    setup() {
      notes = useRedirectRuleHints(deps, { field: () => 'moves', rules: () => rules.value, primary: () => 'en' })
      return () => h('div')
    },
  })
  return { calls, rules, probe: () => mountSuspended(Probe), notes: () => notes }
}

function withoutMatch() {
  return capabilityResolver({
    ...fullAccessSchema,
    capabilities: Object.fromEntries(
      Object.entries(fullAccessSchema.capabilities).filter(([name]) => name !== 'matchRedirects'),
    ),
  })
}

describe('useRedirectRuleHints', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('asks the match pipeline once, debounced, with the rules as the form holds them', async () => {
    vi.useFakeTimers()
    const s = setup()
    await s.probe()
    s.rules.value = [{ from: '/ab', to: '/x', status: '301' }]
    s.rules.value = [{ from: '/about', to: '/x', status: '301' }]
    await vi.advanceTimersByTimeAsync(700)
    const matchCalls = s.calls.filter((c) => c.route.path.endsWith('/match'))
    expect(matchCalls).toHaveLength(1)
    expect(matchCalls[0]?.body).toEqual({ paths: ['/about'], moves: [{ from: '/about', to: '/x', status: '301' }] })
    expect(s.notes().value.moves?.[0]?.text).toBe('redirects.rule.coversPageExact')
  })

  it('drops what it said about a rule as soon as that rule is changed', async () => {
    vi.useFakeTimers()
    const s = setup()
    await s.probe()
    s.rules.value = [{ from: '/about', to: '/x', status: '301' }]
    await vi.advanceTimersByTimeAsync(700)
    expect(s.notes().value.moves?.[0]).toBeDefined()

    s.rules.value = [{ from: '/about', to: '/y', status: '301' }]
    await vi.advanceTimersByTimeAsync(0)

    expect(s.notes().value.moves?.[0]).toBeUndefined()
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

  const manyPages = Array.from({ length: 1500 }, (_, i) => ({
    id: `p${i}`,
    label: `Page ${i}`,
    parent: null,
    paths: { en: `/p${i}` },
    live: { en: true },
  }))

  async function hintsFor(
    from: string,
    answerMatch: (body: Record<string, unknown> | FormData | undefined, call: number) => unknown,
  ) {
    vi.useFakeTimers()
    const sizes: number[] = []
    function api<T>(route: ApiRoute, init?: ApiRequestOptions): Promise<T> {
      if (!route.path.endsWith('/match')) return Promise.resolve(boundaryCast<T>(manyPages, 'json'))
      const body = init?.body
      sizes.push(body instanceof FormData ? 0 : boundaryCast<unknown[]>(body?.paths, 'json').length)
      try {
        return Promise.resolve(boundaryCast<T>(answerMatch(body, sizes.length), 'json'))
      } catch (e) {
        return Promise.reject(e instanceof Error ? e : new Error('failed'))
      }
    }
    const rules = ref<unknown>([{ from, to: '/x', status: '301' }])
    let notes!: ReturnType<typeof useRedirectRuleHints>
    await mountSuspended(
      defineComponent({
        setup() {
          notes = useRedirectRuleHints(
            { api, capabilities: fullAccessCapabilities, t: (key: string) => key },
            { field: () => 'moves', rules: () => rules.value, primary: () => 'en' },
          )
          return () => h('div')
        },
      }),
    )
    await vi.advanceTimersByTimeAsync(700)
    return { sizes, notes: () => notes.value.moves ?? {} }
  }

  it('asks about every live page, in blocks, and warns about a page past the first block', async () => {
    const s = await hintsFor('/p1200', matchAnswer)
    expect(s.sizes).toEqual([1000, 500])
    expect(s.notes()[0]?.text).toBe('redirects.rule.coversPageExact')
  })

  it('says it could not check, rather than nothing, when a block fails', async () => {
    const s = await hintsFor('/p1200', (body, call) => {
      if (call === 2) throw new Error('unavailable')
      return matchAnswer(body)
    })
    expect(s.notes()[0]?.text).toBe('redirects.rule.unchecked')
  })
})
