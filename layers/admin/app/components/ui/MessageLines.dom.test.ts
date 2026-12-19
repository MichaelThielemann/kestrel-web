import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import { TECHNICAL_LINE } from '../../utils/api-failure'
import MessageLines from './MessageLines.vue'

describe('KestrelUiMessageLines', () => {
  it('shows a text without a technical line as one message', async () => {
    const wrapper = await mountSuspended(MessageLines, { props: { text: 'Saved.' } })

    expect(wrapper.get('.ui-message-lines__message').text()).toBe('Saved.')
    expect(wrapper.find('.ui-message-lines__technical').exists()).toBe(false)
  })

  it('sets the technical line apart from the message', async () => {
    const wrapper = await mountSuspended(MessageLines, { props: { text: `The change took too long.${TECHNICAL_LINE}pipeline updatePage · error ID a1b2` } })

    expect(wrapper.get('.ui-message-lines__message').text()).toBe('The change took too long.')
    expect(wrapper.get('.ui-message-lines__technical').text()).toBe('pipeline updatePage · error ID a1b2')
  })
})
