import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import ButtonGroup from './ButtonGroup.vue'

describe('KestrelUiButtonGroup', () => {
  it('shows the count of an option after its label and leaves options without one alone', async () => {
    const wrapper = await mountSuspended(ButtonGroup, {
      props: {
        modelValue: 'a',
        options: [
          { label: 'All', value: 'a', count: 17 },
          { label: 'None', value: 'b', count: 0 },
          { label: 'Plain', value: 'c' },
        ],
      },
    })

    const items = wrapper.findAll('.ui-btngroup__item')
    expect(items.map((i) => i.text().replace(/\s+/g, ' '))).toEqual(['All 17', 'None 0', 'Plain'])
    expect(items[2]!.find('.ui-btngroup__count').exists()).toBe(false)
  })

  it('draws segment icons at 16px and the check of a pill at 14px', async () => {
    const segments = await mountSuspended(ButtonGroup, {
      props: {
        modelValue: 'a',
        checkmark: true,
        options: [
          { label: 'Grid', value: 'a' },
          { label: 'List', value: 'b', icon: 'list' },
        ],
      },
    })
    expect(segments.findAll('.ui-icon').map((icon) => icon.attributes('width'))).toEqual(['16px', '16px'])

    const pills = await mountSuspended(ButtonGroup, {
      props: {
        modelValue: ['a'],
        multiple: true,
        options: [
          { label: 'One', value: 'a' },
          { label: 'Two', value: 'b' },
        ],
      },
    })
    expect(pills.findAll('.ui-icon').map((icon) => icon.attributes('width'))).toEqual(['14px'])
  })
})
