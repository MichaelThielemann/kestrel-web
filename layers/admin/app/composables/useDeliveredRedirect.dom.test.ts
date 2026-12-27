import { flushPromises } from '@vue/test-utils'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import { fullAccessCapabilities } from '../actions/__fixtures__/fake-deps'
import type { ApiRequestOptions } from '../actions/types'
import type { DeliveryEntry } from '../types/api'
import type { ApiRoute } from '../utils/capabilities'
import { useDeliveredRedirect } from './useDeliveredRedirect'

function entry(over: Partial<DeliveryEntry> = {}): DeliveryEntry {
  return {
    type: 'pages',
    docId: 'p1',
    locale: 'en',
    state: 'live',
    path: '/about',
    error: null,
    publishedAt: 1,
    stale: false,
    staleSince: null,
    staleFailed: false,
    staleError: null,
    dependencies: 1,
    withheld: null,
    ...over,
  }
}

interface Saved {
  slug: string
  parent?: string | null
}

async function setup(
  initial: DeliveryEntry | null,
  saved: Saved | null = null,
  initiallyCovered: string[] = ['/about'],
) {
  const asked: unknown[] = []
  const previews: unknown[] = []
  const options: (ApiRequestOptions | undefined)[] = []
  let covered = initiallyCovered
  let broken = false
  function api<T>(route: ApiRoute, init?: ApiRequestOptions): Promise<T> {
    options.push(init)
    if (route.path.endsWith('/preview-path')) {
      previews.push(init?.body)
      const { slug } = boundaryCast<{ slug: string }>(init?.body, 'json')
      return Promise.resolve(
        boundaryCast<T>({ path: `/${slug}`, reachable: true, conflict: null, reason: null }, 'json'),
      )
    }
    if (broken) return Promise.reject(new Error('unavailable'))
    asked.push(init?.body)
    const paths = boundaryCast<{ paths: string[] }>(init?.body, 'json').paths
    return Promise.resolve(
      boundaryCast<T>(
        {
          matches: paths.map((path) => ({
            path,
            rule: covered.includes(path) ? { row: 1, from: path, to: '/x', status: 301 } : null,
          })),
          skippedRules: [],
        },
        'json',
      ),
    )
  }
  const delivered = ref(initial)
  const stored = ref(saved)
  let redirected!: ReturnType<typeof useDeliveredRedirect>
  await mountSuspended(
    defineComponent({
      setup() {
        redirected = useDeliveredRedirect(
          {
            api,
            capabilities: {
              ...fullAccessCapabilities,
              hasVerb: () => true,
              verbRoute: () => ({ method: 'POST', path: '/pages/preview-path' }),
            },
          },
          () => delivered.value,
          () => stored.value && { collection: 'pages', id: 'p1', locale: 'en', ...stored.value },
        )
        return () => h('div')
      },
    }),
  )
  await flushPromises()
  return {
    options,
    asked,
    previews,
    delivered,
    stored,
    redirected: () => redirected.value,
    cover: (paths: string[]) => {
      covered = paths
    },
    fail: () => {
      broken = true
    },
  }
}
describe('useDeliveredRedirect', () => {
  it('sends every request as one the page makes by itself', async () => {
    const s = await setup(entry({ state: 'error', path: null, publishedAt: null }), { slug: 'about' })

    expect(s.options.map((init) => init?.quiet)).toEqual([true, true])
  })

  it('asks the match pipeline about the delivered path and follows its answer', async () => {
    const s = await setup(entry())
    expect(s.asked).toEqual([{ paths: ['/about'] }])
    expect(s.redirected()).toBe('/about')
  })

  it('asks again when the delivery is read again, so a rule added meanwhile is seen', async () => {
    const s = await setup(entry({ path: '/team' }))
    expect(s.redirected()).toBeNull()
    s.cover(['/team'])
    s.delivered.value = entry({ path: '/team' })
    await flushPromises()
    expect(s.redirected()).toBe('/team')
  })

  it('asks nothing for a draft or for an entry without a delivered path', async () => {
    const s = await setup(entry({ state: 'draft' }))
    s.delivered.value = entry({ path: null })
    await flushPromises()
    expect(s.asked).toEqual([])
    expect(s.redirected()).toBeNull()
  })

  it('asks about the saved address when the first publish failed and has no delivered path', async () => {
    const s = await setup(entry({ state: 'error', path: null, publishedAt: null }), { slug: 'about' })
    expect(s.previews).toEqual([{ slug: 'about', locale: 'en', id: 'p1' }])
    expect(s.redirected()).toBe('/about')
  })

  it('asks about the saved address of a live page moved to a covered one, whose error row keeps the old path', async () => {
    const s = await setup(entry({ state: 'error', path: '/old' }), { slug: 'about', parent: null })
    expect(s.previews).toEqual([{ slug: 'about', locale: 'en', id: 'p1', parent: null }])
    expect(s.asked).toEqual([{ paths: ['/about'] }])
    expect(s.redirected()).toBe('/about')
  })

  it('keeps a real failure a failure, whatever slug is not saved yet', async () => {
    const s = await setup(entry({ state: 'error', path: '/team' }), { slug: 'team' })
    expect(s.asked).toEqual([{ paths: ['/team'] }])
    expect(s.redirected()).toBeNull()
  })

  it('keeps the last answer when asking again fails', async () => {
    const s = await setup(entry())
    s.fail()
    s.delivered.value = entry()
    await flushPromises()
    expect(s.redirected()).toBe('/about')
  })
})
