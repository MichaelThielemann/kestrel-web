import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import InsightsTabLabel from './InsightsTabLabel.vue'

describe('InsightsTabLabel', () => {
  it('shows only the label without a count', async () => {
    const wrapper = await mountSuspended(InsightsTabLabel, { props: { label: 'Config', count: 0 } })

    expect(wrapper.text()).toBe('Config')
    expect(wrapper.find('.ui-badge').exists()).toBe(false)
  })

  it('shows the count as a badge that is hidden from assistive technology and spells it out for them', async () => {
    const wrapper = await mountSuspended(InsightsTabLabel, { props: { label: 'Config', count: 3 } })

    expect(wrapper.get('.ui-badge').attributes('aria-hidden')).toBe('true')
    expect(wrapper.get('.ui-badge').text()).toBe('3')
    expect(wrapper.get('.insights-tab-count').text()).toBe(
      (en['insights.config.tabCount'] ?? '').replace('{count}', '3'),
    )
  })
})
