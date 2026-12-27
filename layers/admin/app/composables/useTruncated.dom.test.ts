import { describe, expect, it } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { mount } from '@vue/test-utils'
import { useTruncated } from './useTruncated'

function harness(client: number, scroll: number, hiddenCounts?: boolean) {
  return defineComponent({
    setup() {
      const el = ref<HTMLElement | null>(null)
      const truncated = useTruncated(el, () => 'label', hiddenCounts)
      return () =>
        h('span', {
          ref: (node: unknown) => {
            if (!(node instanceof HTMLElement)) return
            Object.defineProperty(node, 'clientWidth', { configurable: true, value: client })
            Object.defineProperty(node, 'scrollWidth', { configurable: true, value: scroll })
            el.value = node
          },
          'data-truncated': String(truncated.value),
        })
    },
  })
}

describe('useTruncated', () => {
  it('reports a label whose text is wider than its box', async () => {
    const wrapper = mount(harness(100, 180))
    await wrapper.vm.$nextTick()
    expect(wrapper.attributes('data-truncated')).toBe('true')
    wrapper.unmount()
  })

  it('reports a label that fits, and a visually hidden one, as not truncated', async () => {
    const fits = mount(harness(100, 100))
    const hidden = mount(harness(1, 60))
    await fits.vm.$nextTick()
    expect(fits.attributes('data-truncated')).toBe('false')
    expect(hidden.attributes('data-truncated')).toBe('false')
    fits.unmount()
    hidden.unmount()
  })

  it('reports a label hidden for want of room as truncated where that counts, but not one that is not shown at all', async () => {
    const hidden = mount(harness(1, 60, true))
    const gone = mount(harness(0, 0, true))
    await hidden.vm.$nextTick()
    expect(hidden.attributes('data-truncated')).toBe('true')
    expect(gone.attributes('data-truncated')).toBe('false')
    hidden.unmount()
    gone.unmount()
  })
})
