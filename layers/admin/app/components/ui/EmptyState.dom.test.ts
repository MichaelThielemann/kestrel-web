import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import EmptyState from './EmptyState.vue'

describe('EmptyState', () => {
  it('shows the icon, title, description and action in a dashed box by default', async () => {
    const wrapper = await mountSuspended(EmptyState, {
      props: { icon: 'file-text', title: 'No entries', description: 'Create one.' },
      slots: { action: '<button type="button">New</button>' },
    })
    expect(wrapper.classes()).not.toContain('ui-empty--page')
    expect(wrapper.find('.ui-empty__icon').exists()).toBe(true)
    expect(wrapper.find('.ui-art').exists()).toBe(false)
    expect(wrapper.text()).toContain('No entries')
    expect(wrapper.get('.ui-empty__action button').text()).toBe('New')
  })

  it('draws the illustration beside the text of a whole empty page, hidden from assistive technology, and keeps text and action', async () => {
    const wrapper = await mountSuspended(EmptyState, {
      props: { icon: 'file-text', title: 'No media yet', description: 'Upload files.', illustration: true },
      slots: { action: '<button type="button">Upload</button>' },
    })
    expect(wrapper.classes()).toContain('ui-empty--page')
    expect(wrapper.find('.ui-empty__icon').exists()).toBe(false)
    const art = wrapper.get('.ui-empty__art')
    expect(art.attributes('aria-hidden')).toBe('true')
    expect(art.get('svg').attributes('aria-hidden')).toBe('true')
    expect(wrapper.get('.ui-empty__body').element.contains(art.element)).toBe(false)
    expect(wrapper.get('.ui-empty__body').text()).toContain('No media yet')
    expect(wrapper.get('.ui-empty__body button').text()).toBe('Upload')
  })
})
