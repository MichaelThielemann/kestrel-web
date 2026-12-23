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

  it('marks only the error id segment as one that never breaks inside the id', async () => {
    const wrapper = await mountSuspended(MessageLines, { props: { text: timeout, copyId: false } })

    expect(wrapper.findAll('.ui-message-lines__part').map((part) => part.classes('ui-message-lines__part--id'))).toEqual([false, true])
  })

  it('offers to copy the error id beside it, unless the display copies it elsewhere', async () => {
    const withCopy = await mountSuspended(MessageLines, { props: { text: timeout } })
    expect(withCopy.findAll('.ui-message-lines__part')[1]!.find('button').attributes('aria-label')).toContain('a1b2')

    const without = await mountSuspended(MessageLines, { props: { text: timeout, copyId: false } })
    expect(without.find('.ui-message-lines__technical button').exists()).toBe(false)
  })

  it('keeps a hyphenated name together on one line and offers break points inside it when asked to', async () => {
    const wrapper = await mountSuspended(MessageLines, { props: { text: 'Not restored: old-flyer.png and more', keepNames: true } })

    const names = wrapper.findAll('.ui-message-lines__name')
    expect(names.map((name) => name.text())).toEqual(['old-flyer.png'])
    expect(names[0]!.findAll('wbr')).toHaveLength(2)
    expect(wrapper.get('.ui-message-lines__message').text()).toBe('Not restored: old-flyer.png and more')
  })

  it('leaves the message as it is without keepNames', async () => {
    const wrapper = await mountSuspended(MessageLines, { props: { text: 'Not restored: old-flyer.png' } })

    expect(wrapper.find('.ui-message-lines__name').exists()).toBe(false)
  })

  it('shows the fix on a line of its own', async () => {
    const wrapper = await mountSuspended(MessageLines, { props: { text: { message: 'Nothing was sent.', fix: 'Sign in again.' } } })

    expect(wrapper.get('.ui-message-lines__message').text()).toBe('Nothing was sent.')
    expect(wrapper.get('.fix-line').text()).toContain('Sign in again.')
  })
})
