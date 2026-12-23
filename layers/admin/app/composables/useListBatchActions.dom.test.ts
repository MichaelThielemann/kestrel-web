import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { computed, defineComponent, h } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema } from '#kestrel-admin/types/api'
import { fakeDeps } from '../actions/__fixtures__/fake-deps'
import { useListBatchActions } from './useListBatchActions'

const { current } = vi.hoisted((): { current: { deps: unknown } } => ({ current: { deps: null } }))
mockNuxtImport('useActionDeps', () => () => current.deps)
mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => boundaryCast<AdminSchema>({
    locales: { all: ['en'], primary: 'en', prefixPrimary: false },
    collections: [{ name: 'pages', capabilities: { referrersMany: { method: 'GET', path: '/admin/references/to/pages' } } }],
    features: [],
    capabilities: {},
  }, 'json')),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

describe('useListBatchActions', () => {
  it('sends the delete only for the entries the preview did not block', async () => {
    const refusal = { reason: 'reference', step: 'references.guard:pages', type: 'pages', id: 'x' }
    const { deps, calls } = fakeDeps([{ referrers: {}, refusals: { a: [refusal], b: [], c: [] } }, {}, {}])
    current.deps = deps
    let actions: ReturnType<typeof useListBatchActions> | undefined
    const wrapper = await mountSuspended(defineComponent({
      setup() {
        actions = useListBatchActions(computed(() => 'pages'), () => {}, computed(() => undefined))
        return () => h('div')
      },
    }))
    onTestFinished(() => wrapper.unmount())

    await actions?.askDelete(['a', 'b', 'c'])
    await actions?.confirmDelete()

    expect(calls.slice(1).map((call) => call.route.path.split('/').pop())).toEqual(['b', 'c'])
  })
})
