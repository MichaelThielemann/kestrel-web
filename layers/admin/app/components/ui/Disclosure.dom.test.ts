import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import Disclosure from './Disclosure.vue'

const slots = { summary: () => 'Details', default: () => h('p', 'The whole note') }

async function mountDisclosure(attrs: Record<string, unknown> = {}, props: { label?: string; plain?: boolean } = {}) {
  const wrapper = await mountSuspended(Disclosure, { slots, attrs, props, attachTo: document.body })
  onTestFinished(() => wrapper.unmount())
  return wrapper
}

describe('KestrelUiDisclosure', () => {
  it('starts closed and opens from its summary', async () => {
    const wrapper = await mountDisclosure()
    expect(wrapper.element).toBeInstanceOf(HTMLDetailsElement)
    expect(wrapper.attributes('open')).toBeUndefined()
    expect(wrapper.get('summary').text()).toBe('Details')
    expect(wrapper.get('summary').find('.ui-icon').exists()).toBe(true)

    await wrapper.get('summary').trigger('click')

    expect(wrapper.attributes('open')).toBeDefined()
    expect(wrapper.text()).toContain('The whole note')
  })

  it('follows its model and reports what the reader does', async () => {
    const open = ref(false)
    const wrapper = await mountSuspended(
      defineComponent({
        setup: () => () =>
          h(
            Disclosure,
            {
              open: open.value,
              'onUpdate:open': (value: boolean) => {
                open.value = value
              },
            },
            slots,
          ),
      }),
      { attachTo: document.body },
    )
    onTestFinished(() => wrapper.unmount())
    await wrapper.get('summary').trigger('click')
    await vi.waitFor(() => expect(open.value).toBe(true))
    expect(wrapper.get('details').attributes('open')).toBeDefined()
    open.value = false
    await nextTick()
    expect(wrapper.get('details').attributes('open')).toBeUndefined()
  })

  it('starts open when told to, and names its summary where the visible text is not enough', async () => {
    const wrapper = await mountDisclosure({ open: true }, { label: 'Details: error', plain: true })

    expect(wrapper.attributes('open')).toBeDefined()
    expect(wrapper.get('summary').attributes('aria-label')).toBe('Details: error')
    expect(wrapper.attributes('data-plain')).toBe('')
  })
})
