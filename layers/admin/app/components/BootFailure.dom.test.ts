import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import BootFailure from './BootFailure.vue'

describe('BootFailure', () => {
  it('marks the failure with the crossed circle of an error', async () => {
    const wrapper = await mountSuspended(BootFailure, { props: { error: 'The server did not answer.' } })

    expect(wrapper.get('.boot-failure__icon').attributes('data-icon')).toBe('circle-x')
  })
})

describe('BootFailure before the role of the reader is known', () => {
  it('says one line about what to do, and only that one', async () => {
    const wrapper = await mountSuspended(BootFailure, { props: { error: 'The server says that its start failed.' } })

    expect(wrapper.findAll('.fix-line')).toHaveLength(1)
    expect(wrapper.find('.boot-failure__hint').exists()).toBe(false)
  })
})

describe('BootFailure with a failure that names its own step', () => {
  it('keeps that step instead of the general one', async () => {
    const wrapper = await mountSuspended(BootFailure, {
      props: { error: { message: 'Too many requests.', fix: 'Wait a minute.' } },
    })

    expect(wrapper.findAll('.fix-line')).toHaveLength(1)
    expect(wrapper.get('.fix-line').text()).toContain('Wait a minute.')
  })
})

describe('BootFailure with the text of the server', () => {
  it('says what to do before the folded server message, as every other place does', async () => {
    const wrapper = await mountSuspended(BootFailure, {
      props: {
        error: {
          message: 'Not ready.',
          technical: [{ text: 'rollback failed', server: true }],
          unworded: 'all' as const,
        },
      },
    })
    const html = wrapper.html()

    expect(wrapper.findAll('.fix-line')).toHaveLength(1)
    expect(html.indexOf('fix-line')).toBeLessThan(html.indexOf('server-message'))
  })
})
