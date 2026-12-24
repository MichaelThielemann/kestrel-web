import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import MessageLines from './MessageLines.vue'

const text = { message: 'Required fields are empty: Title, Rules › Row 2 › To.', places: [{ label: 'Title', pointer: '/title' }, { label: 'Rules › Row 2 › To', pointer: '/rules/1/to' }] }

describe('message lines with places', () => {
  it('leads to each place from its name in the sentence', async () => {
    const wrapper = await mountSuspended(MessageLines, { props: { text, linkPlaces: true } })

    expect(wrapper.get('.ui-message-lines__message').text()).toBe(text.message)
    const buttons = wrapper.findAll('button.ui-message-lines__place')
    expect(buttons.map((button) => button.text())).toEqual(['Title', 'Rules › Row 2 › To'])

    await buttons[1]!.trigger('click')
    expect(wrapper.emitted('place')).toEqual([['/rules/1/to']])
  })

  it('names the places as text where there is nothing to lead to', async () => {
    const wrapper = await mountSuspended(MessageLines, { props: { text } })

    expect(wrapper.find('button').exists()).toBe(false)
    expect(wrapper.text()).toBe(text.message)
  })
})
