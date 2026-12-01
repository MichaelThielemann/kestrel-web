import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import Select from './Select.vue'

const options = [{ label: 'Pages', value: 'pages' }, { label: 'Posts', value: 'posts' }]

async function mountSelect(modelValue: string | null) {
  const wrapper = await mountSuspended(Select, { props: { modelValue, options, placeholder: 'Choose a collection…' }, attachTo: document.body })
  const select = wrapper.get('select').element
  return { wrapper, selectedText: select instanceof HTMLSelectElement ? select.selectedOptions[0]?.textContent : undefined }
}

describe('UiSelect placeholder', () => {
  it('shows the placeholder for a null model', async () => {
    const { wrapper, selectedText } = await mountSelect(null)
    expect(selectedText).toBe('Choose a collection…')
    wrapper.unmount()
  })

  it('shows the placeholder for an empty string model', async () => {
    const { wrapper, selectedText } = await mountSelect('')
    expect(selectedText).toBe('Choose a collection…')
    wrapper.unmount()
  })

  it('shows the option that matches the model', async () => {
    const { wrapper, selectedText } = await mountSelect('posts')
    expect(selectedText).toBe('Posts')
    wrapper.unmount()
  })

  it('keeps the placeholder option unselectable', async () => {
    const { wrapper } = await mountSelect(null)
    expect(wrapper.get('option').attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })

  it('shows no placeholder option without a placeholder', async () => {
    const wrapper = await mountSuspended(Select, { props: { modelValue: 'pages', options }, attachTo: document.body })
    expect(wrapper.findAll('option')).toHaveLength(2)
    wrapper.unmount()
  })
})
