import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { useMediaFocusReturn } from './useMediaFocusReturn'

describe('useMediaFocusReturn', () => {
  it('puts lost focus on the library root as soon as the view has settled', async () => {
    vi.useFakeTimers()
    onTestFinished(() => {
      vi.useRealTimers()
    })
    const root = ref<HTMLElement | null>(null)
    let focusReturn: ReturnType<typeof useMediaFocusReturn> | undefined
    const wrapper = await mountSuspended(
      defineComponent({
        setup() {
          focusReturn = useMediaFocusReturn({
            root,
            keys: ref([]),
            keyboard: { focus: () => {}, focusActive: () => false },
          })
          return () => h('div', { ref: root, tabindex: -1 })
        },
      }),
      { attachTo: document.body },
    )
    onTestFinished(() => wrapper.unmount())

    focusReturn?.settle()
    await vi.advanceTimersByTimeAsync(0)

    expect(document.activeElement).toBe(root.value)
  })
})
