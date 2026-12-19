import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import MessageLines from './MessageLines.vue'

const timeout = {
  message: 'The change took too long.\nIt was rolled back.',
  technical: [{ text: 'pipeline updatePage' }, { text: 'error ID a1b2', errorId: 'a1b2' }],
}

describe('KestrelUiMessageLines', () => {
  it('shows a plain string as one message, line breaks and all', async () => {
    const wrapper = await mountSuspended(MessageLines, { props: { text: 'Saved.\nAll of it.' } })

    expect(wrapper.get('.ui-message-lines__message').text()).toBe('Saved.\nAll of it.')
    expect(wrapper.find('.ui-message-lines__technical').exists()).toBe(false)
  })

  it('sets the technical segments apart from the message, each in its own span that starts with its separator', async () => {
    const wrapper = await mountSuspended(MessageLines, { props: { text: timeout } })
    const plain = (text: string) => text.replaceAll('\u00a0', ' ')

    expect(wrapper.get('.ui-message-lines__message').text()).toBe(timeout.message)
    expect(wrapper.findAll('.ui-message-lines__part').map((part) => plain(part.text()))).toEqual(['pipeline updatePage', '· error ID a1b2'])
    expect(plain(wrapper.get('.ui-message-lines__technical').text())).toBe('pipeline updatePage · error ID a1b2')
  })

  it('shows two segments with the same text both', async () => {
    const wrapper = await mountSuspended(MessageLines, { props: { text: { message: 'Failed.', technical: [{ text: 'step a' }, { text: 'step a' }] } } })

    expect(wrapper.findAll('.ui-message-lines__part')).toHaveLength(2)
  })

  it('offers to copy the error id beside it, unless the display copies it elsewhere', async () => {
    const withCopy = await mountSuspended(MessageLines, { props: { text: timeout } })
    expect(withCopy.findAll('.ui-message-lines__part')[1]!.find('button').attributes('aria-label')).toContain('a1b2')

    const without = await mountSuspended(MessageLines, { props: { text: timeout, copyId: false } })
    expect(without.find('.ui-message-lines__technical button').exists()).toBe(false)
  })
})
