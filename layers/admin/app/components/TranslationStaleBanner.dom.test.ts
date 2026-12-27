import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, vi } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import TranslationStaleBanner from './TranslationStaleBanner.vue'
import { keyboardFocus } from '../utils/__fixtures__/keyboard-focus'

const props = { sourceLocale: 'de', canConfirm: true, canWrite: true, dirty: false, busy: false, refusal: '' }

describe('TranslationStaleBanner', () => {
  it('names the source language and lets a writer confirm the translation as current', async () => {
    const wrapper = await mountSuspended(TranslationStaleBanner, { props })
    expect(wrapper.text()).toContain(en['editor.translationStale'].replace('{locale}', 'DE'))
    await wrapper.get('button').trigger('click')
    expect(wrapper.emitted('confirm')).toHaveLength(1)
  })

  it('offers no confirmation to a reader who may not write', async () => {
    const wrapper = await mountSuspended(TranslationStaleBanner, { props: { ...props, canConfirm: false } })
    expect(wrapper.find('button').exists()).toBe(false)
  })

  it('disables the confirmation while the form has unsaved changes and says why', async () => {
    const wrapper = await mountSuspended(TranslationStaleBanner, {
      props: { ...props, dirty: true },
      attachTo: document.body,
    })
    const button = wrapper.get('button')
    expect(button.attributes('disabled')).toBeDefined()
    await button.trigger('click')
    expect(wrapper.emitted('confirm')).toBeUndefined()
    const hint = wrapper.get('.ui-disabled-hint')
    expect(hint.attributes('tabindex')).toBe('0')
    await keyboardFocus(hint)
    await vi.waitFor(() =>
      expect(document.body.querySelector('.ui-tooltip')?.textContent).toContain(en['editor.translationCurrentUnsaved']),
    )
    wrapper.unmount()
  })

  it('shows the refusal of a confirmation beside the notice', async () => {
    const wrapper = await mountSuspended(TranslationStaleBanner, {
      props: { ...props, refusal: en['editor.translationCurrentStale'] },
    })
    expect(wrapper.text()).toContain(en['editor.translationCurrentStale'])
    expect(wrapper.find('button').exists()).toBe(true)
  })

  it('tells a reader only that the source changed', async () => {
    const wrapper = await mountSuspended(TranslationStaleBanner, {
      props: { ...props, canConfirm: false, canWrite: false },
    })
    expect(wrapper.text()).toBe(en['editor.translationStaleReader'].replace('{locale}', 'DE'))
  })
})
