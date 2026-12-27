import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import { h } from 'vue'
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
    expect(wrapper.findAll('.ui-message-lines__part').map((part) => plain(part.text()))).toEqual([
      'pipeline updatePage',
      '· error ID a1b2',
    ])
    expect(plain(wrapper.get('.ui-message-lines__technical').text())).toBe('pipeline updatePage · error ID a1b2')
  })

  it('shows two segments with the same text both', async () => {
    const wrapper = await mountSuspended(MessageLines, {
      props: { text: { message: 'Failed.', technical: [{ text: 'step a' }, { text: 'step a' }] } },
    })

    expect(wrapper.findAll('.ui-message-lines__part')).toHaveLength(2)
  })

  it('marks only the error id segment as one that never breaks inside the id', async () => {
    const wrapper = await mountSuspended(MessageLines, { props: { text: timeout, copyId: false } })

    expect(
      wrapper.findAll('.ui-message-lines__part').map((part) => part.classes('ui-message-lines__part--id')),
    ).toEqual([false, true])
  })

  it('offers to copy the error id beside it, unless the display copies it elsewhere', async () => {
    const withCopy = await mountSuspended(MessageLines, { props: { text: timeout } })
    expect(withCopy.findAll('.ui-message-lines__part')[1]!.find('button').attributes('aria-label')).toContain('a1b2')

    const without = await mountSuspended(MessageLines, { props: { text: timeout, copyId: false } })
    expect(without.find('.ui-message-lines__technical button').exists()).toBe(false)
  })

  it('keeps a hyphenated name together on one line and offers break points inside it when asked to', async () => {
    const wrapper = await mountSuspended(MessageLines, {
      props: { text: 'Not restored: old-flyer.png and more', keepNames: true },
      attachTo: document.body,
    })

    const names = wrapper.findAll('.ui-message-lines__name')
    expect(names.map((name) => name.text())).toEqual(['old-flyer.png'])
    expect(names[0]!.findAll('wbr')).toHaveLength(2)
    expect(names[0]!.classes()).not.toContain('ui-message-lines__name--address')
    expect(wrapper.get('.ui-message-lines__message').text()).toBe('Not restored: old-flyer.png and more')
  })

  it('lets an address run in the text', async () => {
    const wrapper = await mountSuspended(MessageLines, {
      props: { text: 'Taken: /old-page and „/new-page“ beside old-flyer.png', keepNames: true },
    })

    expect(wrapper.findAll('.ui-message-lines__name--address').map((name) => name.text())).toEqual([
      '/old-page',
      '„/new-page“',
    ])
  })

  it('leaves the message as it is without keepNames', async () => {
    const wrapper = await mountSuspended(MessageLines, { props: { text: 'Not restored: old-flyer.png' } })

    expect(wrapper.find('.ui-message-lines__name').exists()).toBe(false)
  })

  it('shows the fix on a line of its own', async () => {
    const wrapper = await mountSuspended(MessageLines, {
      props: { text: { message: 'Nothing was sent.', fix: 'Sign in again.' } },
    })

    expect(wrapper.get('.ui-message-lines__message').text()).toBe('Nothing was sent.')
    expect(wrapper.get('.fix-line').text()).toContain('Sign in again.')
  })

  const folded = { message: 'Saving failed.', technical: [{ text: 'the store refuses every call', server: true }] }

  it('folds the text of the server away until it is asked for, inside a block element', async () => {
    const wrapper = await mountSuspended(MessageLines, { props: { text: folded }, attachTo: document.body })
    const details = wrapper.get('details')

    expect(wrapper.element).toBeInstanceOf(HTMLDivElement)
    expect((details.element as HTMLDetailsElement).open).toBe(false)
    await details.get('summary').trigger('click')
    expect((details.element as HTMLDetailsElement).open).toBe(true)
    expect(details.text()).toContain('the store refuses every call')
    wrapper.unmount()
  })

  it('has no disclosure without a text of the server, and stays inline', async () => {
    const wrapper = await mountSuspended(MessageLines, {
      props: { text: { message: 'Saving failed.', fix: 'Ask an administrator.' } },
    })

    expect(wrapper.find('details').exists()).toBe(false)
    expect(wrapper.element).toBeInstanceOf(HTMLSpanElement)
  })
})

describe('KestrelUiMessageLines with the text of the server', () => {
  it('names each disclosure after what its row is about', async () => {
    const text = { message: 'Unknown cause.', technical: [{ text: 'boom', server: true }] }
    const wrapper = await mountSuspended(MessageLines, { props: { text, subject: 'Foto-0.png' } })
    expect(wrapper.get('summary').attributes('aria-label')).toContain('Foto-0.png')
  })

  it('gives each thing a failure names a line of its own, between the sentence and what to do', async () => {
    const wrapper = await mountSuspended(MessageLines, {
      props: {
        text: { message: 'Not restored.', lines: ['Title: required.', 'Teaser: too long.'], fix: 'Fill them in.' },
      },
    })
    const lines = wrapper.findAll('.ui-message-lines__line').map((line) => line.text())

    expect(lines).toEqual(['Title: required.', 'Teaser: too long.'])
    expect(wrapper.text().indexOf('Not restored.')).toBeLessThan(wrapper.text().indexOf('Title: required.'))
    expect(wrapper.text().indexOf('Teaser: too long.')).toBeLessThan(wrapper.text().indexOf('Fill them in.'))
  })

  it('leaves the sentence out where the lines say it all', async () => {
    const wrapper = await mountSuspended(MessageLines, {
      props: { text: { message: '', lines: ['Title: required.'] } },
    })

    expect(wrapper.find('.ui-message-lines__message').exists()).toBe(false)
  })
})

describe('KestrelUiMessageLines with several causes', () => {
  it('sets a further fact between the cause and the fix, whatever else the text holds', async () => {
    const text = {
      message: 'Not restored.',
      lines: ['Address: taken.'],
      fix: 'Give the other one a new address.',
      technical: [{ text: 'step a' }],
    }
    const wrapper = await mountSuspended(MessageLines, {
      props: { text },
      slots: { facts: () => h('ul', { class: 'holder' }, 'Held by Harbour.') },
    })

    expect(wrapper.find('div.ui-message-lines').exists()).toBe(true)
    expect(wrapper.text().replace(/\s+/g, ' ')).toMatch(
      /^Not restored\. ?Address: taken\. ?Held by Harbour\. ?Fix: Give the other one a new address\. ?step a$/,
    )
  })

  it('puts the sentence alone into an alert region, without the further facts and the fix', async () => {
    const wrapper = await mountSuspended(MessageLines, {
      props: { text: { message: '3 entries refer to it.', fix: 'Remove the references there.' }, alert: true },
      slots: { facts: () => h('ul', 'Harbour') },
    })

    expect(wrapper.findAll('[role="alert"]').map((region) => region.text())).toEqual(['3 entries refer to it.'])
  })

  it('sets a further fact behind causes that each have their own fix', async () => {
    const text = {
      message: 'A. B.',
      blocks: [
        { message: 'A.', fix: 'Fix A.' },
        { message: 'B.', fix: 'Fix B.' },
      ],
    }
    const wrapper = await mountSuspended(MessageLines, {
      props: { text },
      slots: { facts: () => h('ul', 'Held by Harbour.') },
    })

    expect(wrapper.text().replace(/\s+/g, ' ')).toMatch(/^A\. ?Fix: Fix A\. ?B\. ?Fix: Fix B\. ?Held by Harbour\.$/)
  })

  it('sets each cause above its own fix', async () => {
    const text = {
      message: 'A. B.',
      fix: 'Fix A. Fix B.',
      blocks: [
        { message: 'A.', fix: 'Fix A.' },
        { message: 'B.', fix: 'Fix B.' },
      ],
    }
    const wrapper = await mountSuspended(MessageLines, { props: { text } })
    const blocks = wrapper.findAll('.ui-message-lines__block')
    expect(blocks.map((block) => block.find('.ui-message-lines__message').text())).toEqual(['A.', 'B.'])
    expect(blocks[0]!.text()).toContain('Fix A.')
    expect(blocks[0]!.text()).not.toContain('B.')
    expect(wrapper.findAll('.fix-line')).toHaveLength(2)
  })
})
