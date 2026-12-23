import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import PresenceMark from './PresenceMark.vue'

describe('PresenceMark', () => {
  it('keeps its place and holds nothing to focus or read while nobody else is there', async () => {
    const wrapper = await mountSuspended(PresenceMark, { props: { names: [] } })
    expect(wrapper.classes()).toContain('presence-mark')
    expect(wrapper.find('button').exists()).toBe(false)
    expect(wrapper.text()).toBe('')
    wrapper.unmount()
  })

  it('names everyone in the label of a button that takes the focus', async () => {
    const wrapper = await mountSuspended(PresenceMark, { props: { names: ['Ada Lovelace', 'Grace', 'Alan'] } })
    const button = wrapper.get('button')
    expect(button.attributes('aria-label')).toBe('Being edited by Ada Lovelace, Grace, and Alan')
    expect(button.attributes('aria-describedby')).toBeUndefined()
    expect(button.attributes('type')).toBe('button')
    wrapper.unmount()
  })

  it('takes the tab order of the row it stands in', async () => {
    const wrapper = await mountSuspended(PresenceMark, { props: { names: ['Ada'], tabindex: -1 } })
    expect(wrapper.get('button').attributes('tabindex')).toBe('-1')
    wrapper.unmount()
  })
})
