import { mountSuspended } from '@nuxt/test-utils/runtime'
import { defineComponent, h, ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { PathPreview } from '#kestrel-admin/types/api'
import { answeredPreview } from '../actions/__fixtures__/error-answers'
import { fakeApi, fullAccessCapabilities } from '../actions/__fixtures__/fake-deps'
import { usePathPreview } from './usePathPreview'
import type { PathPreviewState } from './usePathPreview'

async function previewing(answers: PathPreview[], source: { slug?: string, id?: string } = {}) {
  const { api, calls } = fakeApi(answers)
  const slug = ref(source.slug ?? 'kind')
  let state: PathPreviewState | undefined
  const host = defineComponent({
    setup() {
      state = usePathPreview({ api, capabilities: fullAccessCapabilities }, { collection: 'pages', id: source.id ?? 'p1', locale: () => 'en', slug: () => slug.value, parent: () => 'parent-1', live: () => true })
      return () => h('div')
    },
  })
  const wrapper = await mountSuspended(host)
  return { wrapper, calls, slug, state: boundaryCast<PathPreviewState>(state, 'host') }
}

describe('usePathPreview settle', () => {
  it('asks at once for the current slug, locale and parent and answers the preview', async () => {
    const answer = answeredPreview('previewParentWithoutSlug')
    const { wrapper, calls, state } = await previewing([answer, answer])
    const settled = await state.settle()
    expect(settled?.reasonDetail?.code).toBe('parentWithoutSlug')
    expect(calls.at(-1)?.body).toEqual({ slug: 'kind', locale: 'en', id: 'p1', parent: 'parent-1' })
    wrapper.unmount()
  })

  it('drops the request the debounce still held back', async () => {
    vi.useFakeTimers()
    try {
      const answer = answeredPreview('previewParentMissing')
      const { wrapper, calls, slug, state } = await previewing([answer, answer, answer])
      calls.length = 0
      slug.value = 'kind-2'
      await Promise.resolve()
      await state.settle()
      vi.advanceTimersByTime(1000)
      expect(calls).toHaveLength(1)
      wrapper.unmount()
    } finally {
      vi.useRealTimers()
    }
  })

  it('answers nothing for an empty slug', async () => {
    const { wrapper, calls, state } = await previewing([], { slug: '' })
    expect(await state.settle()).toBeNull()
    expect(calls).toHaveLength(0)
    wrapper.unmount()
  })
})
