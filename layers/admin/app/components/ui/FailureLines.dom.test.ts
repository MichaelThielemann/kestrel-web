import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import FailureLines from './FailureLines.vue'

describe('FailureLines', () => {
  it('sets the cause, the fix line and the folded server message apart in one block', async () => {
    const wrapper = await mountSuspended(FailureLines, {
      props: { cause: 'The disk is full.', fix: 'Free space.', server: 'ENOSPC' },
    })

    expect(wrapper.findAll('.ui-failure-lines')).toHaveLength(1)
    expect(wrapper.get('.ui-failure-lines__cause').text()).toBe('The disk is full.')
    expect(wrapper.get('.fix-line').text()).toContain('Free space.')
    expect(wrapper.get('details code').text()).toBe('ENOSPC')
  })

  it('can be a span, for a place inside a button', async () => {
    const wrapper = await mountSuspended(FailureLines, {
      props: { as: 'span', cause: 'The disk is full.', fix: 'Free space.' },
    })

    expect(wrapper.element).toBeInstanceOf(HTMLSpanElement)
    expect(wrapper.findAll('div, p')).toHaveLength(0)
  })

  it('leaves out what it is not given', async () => {
    const wrapper = await mountSuspended(FailureLines, { props: { fix: 'Free space.', server: null } })

    expect(wrapper.find('.ui-failure-lines__cause').exists()).toBe(false)
    expect(wrapper.find('details').exists()).toBe(false)
  })

  it('draws the dash of a missing value for a cause that is not known', async () => {
    const wrapper = await mountSuspended(FailureLines, { props: { cause: null } })

    expect(wrapper.get('.ui-failure-lines__cause .ui-empty-text').get('[aria-hidden="true"]').text()).toBe('—')
  })
})
