import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import LoadingText from './LoadingText.vue'

describe('KestrelUiLoadingText', () => {
  it('announces its text and keeps the spinner out of the announcement', async () => {
    const wrapper = await mountSuspended(LoadingText, { slots: { default: () => 'Loading roles' } })

    expect(wrapper.attributes('role')).toBe('status')
    expect(wrapper.text()).toBe('Loading roles')
    expect(wrapper.get('.ui-spinner').attributes('aria-hidden')).toBe('true')
  })
})

describe('KestrelUiLoadingText floating', () => {
  it('draws itself as a sign over content only when asked', async () => {
    const floating = await mountSuspended(LoadingText, {
      props: { floating: true },
      slots: { default: () => 'Loading' },
    })
    const inline = await mountSuspended(LoadingText, { slots: { default: () => 'Loading' } })

    expect(floating.classes()).toContain('ui-loading-text--floating')
    expect(inline.classes()).not.toContain('ui-loading-text--floating')
  })
})
