import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import { noticeIcon } from '../../utils/notice-icon'
import Icon from './Icon.vue'
import NoteLine from './NoteLine.vue'

describe('KestrelUiNoteLine', () => {
  it.each(['info', 'success', 'warning', 'error'] as const)(
    'draws the icon of the %s tone before the words',
    async (tone) => {
      const wrapper = await mountSuspended(NoteLine, { props: { tone }, slots: { default: () => 'Words' } })
      expect(wrapper.get('p').classes()).toContain('ui-note-line')
      expect(wrapper.attributes('data-tone')).toBe(tone)
      expect(wrapper.findComponent(Icon).props('name')).toBe(noticeIcon[tone])
      expect(wrapper.text()).toBe('Words')
    },
  )

  it('takes another icon, a smaller size and a span inside a button', async () => {
    const wrapper = await mountSuspended(NoteLine, {
      props: { tone: 'warning', icon: 'clock', size: 'sm', as: 'span' },
    })
    expect(wrapper.get('span').classes()).toContain('ui-note-line')
    expect(wrapper.findComponent(Icon).props()).toMatchObject({ name: 'clock', size: 14 })
  })
})
