import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import InsightsStepCard from './InsightsStepCard.vue'

describe('InsightsStepCard', () => {
  it('folds as a kit disclosure with its chevron, closed at first, named in its summary', async () => {
    const step = {
      name: 'media.upload',
      module: 'media/default',
      factory: false,
      description: { summary: 'Uploads.', reads: [], writes: [] },
    }
    const wrapper = await mountSuspended(InsightsStepCard, { props: { step } })
    const card = wrapper.get('details')

    expect(card.classes()).toEqual(expect.arrayContaining(['ui-disclosure', 'insights-step']))
    expect(card.attributes('open')).toBeUndefined()
    expect(card.find('summary .ui-disclosure__chevron').exists()).toBe(true)
    expect(card.get('summary').text()).toContain('media.upload')
  })
})
