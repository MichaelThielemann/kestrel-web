import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, vi } from 'vitest'
import UiRichtext from './Richtext.vue'

async function mountEditor(props: { lang?: string }) {
  const wrapper = await mountSuspended(UiRichtext, {
    props: { modelValue: '<p>Hello</p>', locale: 'de', ...props },
    attachTo: document.body,
  })
  await vi.waitFor(() => expect(wrapper.find('.ProseMirror').exists()).toBe(true))
  return wrapper
}

describe('ui/Richtext language', () => {
  it('puts lang on the editable element only', async () => {
    const wrapper = await mountEditor({ lang: 'en' })
    expect(wrapper.get('.ProseMirror').attributes('lang')).toBe('en')
    expect(wrapper.get('.ui-richtext').attributes('lang')).toBeUndefined()
    expect(wrapper.get('.ui-rt-toolbar').attributes('lang')).toBeUndefined()
    expect(wrapper.findAll('[lang]')).toHaveLength(1)
    wrapper.unmount()
  })

  it('carries no lang without the prop', async () => {
    const wrapper = await mountEditor({})
    expect(wrapper.find('[lang]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('follows a changed prop and drops the attribute when it goes away', async () => {
    const wrapper = await mountEditor({ lang: 'en' })
    await wrapper.setProps({ lang: 'fr' })
    expect(wrapper.get('.ProseMirror').attributes('lang')).toBe('fr')
    await wrapper.setProps({ lang: undefined })
    expect(wrapper.get('.ProseMirror').attributes('lang')).toBeUndefined()
    wrapper.unmount()
  })
})
