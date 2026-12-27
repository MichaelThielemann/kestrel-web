import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import TextInput from './TextInput.vue'

describe('KestrelUiTextInput', () => {
  const clearing = `button[aria-label="${en['input.clearSearch']}"]`

  it('clears a search with a named button of its own and keeps the focus in the field', async () => {
    const wrapper = await mountSuspended(TextInput, {
      props: { modelValue: 'fox', type: 'search' },
      attachTo: document.body,
    })
    await wrapper.get(clearing).trigger('click')
    expect(wrapper.emitted('update:modelValue')).toEqual([['']])
    expect(document.activeElement).toBe(wrapper.get('input').element)
    wrapper.unmount()
  })

  it.each([
    ['an empty search', { modelValue: '', type: 'search' }],
    ['a disabled search', { modelValue: 'fox', type: 'search', disabled: true }],
    ['a read-only search', { modelValue: 'fox', type: 'search', readonly: true }],
    ['a text field', { modelValue: 'fox', type: 'text' }],
  ] as const)('offers no clearing for %s', async (_case, props) => {
    const wrapper = await mountSuspended(TextInput, { props })
    expect(wrapper.find('button').exists()).toBe(false)
  })

  it('draws the leading icon at 16px in a full field and at 14px in a slim one', async () => {
    const full = await mountSuspended(TextInput, { props: { modelValue: '', icon: 'search' } })
    expect(full.get('.ui-input__icon').attributes('width')).toBe('16px')

    const slim = await mountSuspended(TextInput, { props: { modelValue: '', icon: 'search', slim: true } })
    expect(slim.get('.ui-input__icon').attributes('width')).toBe('14px')
  })
})
