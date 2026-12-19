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

  it('mutes the field while the placeholder shows and not for a value', async () => {
    const empty = await mountSelect(null)
    expect(empty.wrapper.get('select').classes()).toContain('ui-select__field--placeholder')
    empty.wrapper.unmount()
    const emptyString = await mountSelect('')
    expect(emptyString.wrapper.get('select').classes()).toContain('ui-select__field--placeholder')
    emptyString.wrapper.unmount()
    const chosen = await mountSelect('pages')
    expect(chosen.wrapper.get('select').classes()).not.toContain('ui-select__field--placeholder')
    chosen.wrapper.unmount()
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

describe('a select whose value may not fit', () => {
  it('shows the chosen option without a native title, so a cut label stays readable in the open list', async () => {
    const chosen = await mountSuspended(Select, { props: { modelValue: 'review', options: [{ value: 'review', label: 'Wartet auf Freigabe' }] } })
    expect(chosen.get('select').attributes('title')).toBeUndefined()
    expect(chosen.get('option').text()).toBe('Wartet auf Freigabe')
    chosen.unmount()
    const { wrapper: empty } = await mountSelect(null)
    expect(empty.get('select').attributes('title')).toBeUndefined()
    empty.unmount()
  })
})
