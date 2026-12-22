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
    type: 'pages', docId: 'p1', locale: 'en', state: 'live', path: '/about', error: null, publishedAt: 1,
    stale: false, staleSince: null, staleFailed: false, staleError: null, dependencies: 1, ...over,
  }
}

async function setup(initial: DeliveryEntry | null) {
  const asked: unknown[] = []
  let covered = ['/about']
  function api<T>(_route: ApiRoute, init?: ApiRequestOptions): Promise<T> {
    asked.push(init?.body)
    const paths = boundaryCast<{ paths: string[] }>(init?.body, 'json').paths
    return Promise.resolve(boundaryCast<T>({ matches: paths.map((path) => ({ path, rule: covered.includes(path) ? { row: 1, from: path, to: '/x', status: 301 } : null })), skippedRules: [] }, 'json'))
  }
  const delivered = ref(initial)
  let redirected!: ReturnType<typeof useDeliveredRedirect>
  await mountSuspended(defineComponent({
    setup() {
      redirected = useDeliveredRedirect({ api, capabilities: fullAccessCapabilities }, () => delivered.value)
      return () => h('div')
    },
  }))
  await flushPromises()
  return { asked, delivered, redirected: () => redirected.value, cover: (paths: string[]) => { covered = paths } }
}

describe('useDeliveredRedirect', () => {
  it('asks the match pipeline about the delivered path and follows its answer', async () => {
    const s = await setup(entry())
    expect(s.asked).toEqual([{ paths: ['/about'] }])
    expect(s.redirected()).toBe(true)
  })

  it('asks again when the delivery is read again, so a rule added meanwhile is seen', async () => {
    const s = await setup(entry({ path: '/team' }))
    expect(s.redirected()).toBe(false)
    s.cover(['/team'])
    s.delivered.value = entry({ path: '/team' })
    await flushPromises()
    expect(s.redirected()).toBe(true)
  })

  it('asks nothing for a draft or for an entry without a delivered path', async () => {
    const s = await setup(entry({ state: 'draft' }))
    s.delivered.value = entry({ path: null })
    await flushPromises()
    expect(s.asked).toEqual([])
    expect(s.redirected()).toBe(false)
  })
})
