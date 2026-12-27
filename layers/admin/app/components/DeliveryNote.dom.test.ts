import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import DeliveryNote from './DeliveryNote.vue'

describe('DeliveryNote', () => {
  it.each([
    ['failed', 'circle-x'],
    ['info', 'info'],
  ] as const)('marks a %s note with its own icon', async (tone, icon) => {
    const wrapper = await mountSuspended(DeliveryNote, { props: { tone, text: 'Two pages', rows: [], more: 0 } })

    expect(wrapper.get('.delivery-note__head svg').attributes('data-icon')).toBe(icon)
  })

  it('keeps the line of a cause that is not known', async () => {
    const wrapper = await mountSuspended(DeliveryNote, {
      props: { tone: 'failed', text: 'One page', cause: null, rows: [], more: 0 },
    })

    expect(wrapper.find('.ui-failure-lines__cause .ui-empty-text').exists()).toBe(true)
  })

  it.each([
    ['a cause', { cause: 'The cause.', fix: 'The fix.' }],
    [
      'a failed part',
      { failure: { rows: [{ key: 'a', name: 'Hero', cause: 'The cause.' }], where: 'The log.', fix: 'The fix.' } },
    ],
  ])('says the failure, %s, what visitors see and the fix in this order', async (_name, said) => {
    const wrapper = await mountSuspended(DeliveryNote, {
      props: { tone: 'failed', text: 'One page.', visitors: 'The earlier version.', ...said, rows: [], more: 0 },
    })

    expect(wrapper.text().match(/One page\.|The cause\.|The earlier version\.|The fix\./g)).toEqual([
      'One page.',
      'The cause.',
      'The earlier version.',
      'The fix.',
    ])
  })

  it('says below an address what visitors see there', async () => {
    const wrapper = await mountSuspended(DeliveryNote, {
      props: {
        tone: 'failed',
        text: 'One page.',
        rows: [{ key: 'a', path: '/new', note: 'no more tries', visitors: 'It stays at /old.' }],
        more: 0,
      },
    })

    expect(wrapper.get('li').text()).toMatch(/^\/new \(no more tries\)\s*It stays at \/old\.$/)
    expect(wrapper.get('li .delivery-rows__visitors').text()).toBe('It stays at /old.')
  })
})
