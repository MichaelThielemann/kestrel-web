import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import InsertDivider from './InsertDivider.vue'

const mount = (props: Record<string, unknown> = {}) =>
  mountSuspended(InsertDivider, { props: { label: 'Insert at 2', ...props } })

describe('InsertDivider', () => {
  it('offers one named button and reports the press', async () => {
    const wrapper = await mount()
    const button = wrapper.get('button')
    expect(button.attributes('aria-label')).toBe('Insert at 2')
    await button.trigger('click')
    expect(wrapper.emitted('insert')).toHaveLength(1)
  })

  it('shows the button on hover or always as asked, the two looking alike', async () => {
    expect((await mount({ reveal: 'always' })).classes()).toContain('ui-insert-divider--always')
    expect((await mount({ reveal: 'hover' })).classes()).toContain('ui-insert-divider--hover')
  })

  it('keeps only the gap when there is nothing to insert', async () => {
    const wrapper = await mount({ idle: true })
    expect(wrapper.classes()).toContain('ui-insert-divider--idle')
    expect(wrapper.find('button').exists()).toBe(false)
  })

  it('does not insert while disabled', async () => {
    const wrapper = await mount({ disabled: true })
    await wrapper.get('button').trigger('click')
    expect(wrapper.emitted('insert')).toBeUndefined()
  })
})
