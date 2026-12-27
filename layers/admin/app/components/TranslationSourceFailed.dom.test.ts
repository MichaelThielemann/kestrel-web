import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import TranslationSourceFailed from './TranslationSourceFailed.vue'

describe('TranslationSourceFailed', () => {
  it('shows the failure with its error id and asks again on request', async () => {
    const wrapper = await mountSuspended(TranslationSourceFailed, {
      props: { text: 'The source could not be loaded. Error id abc123' },
    })
    expect(wrapper.text()).toContain('Error id abc123')
    const button = wrapper.get('button')
    expect(button.text()).toBe(en['editor.translationSourceRetry'])
    await button.trigger('click')
    expect(wrapper.emitted('retry')).toHaveLength(1)
  })

  it('sets the error id apart and offers the retry as the action of its box', async () => {
    const text = {
      message: 'The source could not be loaded.',
      technical: [{ text: 'Error ID abc123', errorId: 'abc123' }],
    }
    const wrapper = await mountSuspended(TranslationSourceFailed, { props: { text } })
    expect(wrapper.find('.ui-message-lines__part--id').exists()).toBe(true)
    expect(wrapper.get('.ui-alert').classes()).toContain('ui-alert--warning')
    expect(wrapper.get('.ui-alert__actions button').text()).toBe(en['editor.translationSourceRetry'])
  })
})
