import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import TextInput from './TextInput.vue'

describe('KestrelUiTextInput', () => {
  it('draws the leading icon at 16px in a full field and at 14px in a slim one', async () => {
    const full = await mountSuspended(TextInput, { props: { modelValue: '', icon: 'search' } })
    expect(full.get('.ui-input__icon').attributes('width')).toBe('16px')

    const slim = await mountSuspended(TextInput, { props: { modelValue: '', icon: 'search', slim: true } })
    expect(slim.get('.ui-input__icon').attributes('width')).toBe('14px')
  })
})
