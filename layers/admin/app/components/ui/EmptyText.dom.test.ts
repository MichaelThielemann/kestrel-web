import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import EmptyText from './EmptyText.vue'

describe('KestrelUiEmptyText', () => {
  it('says a line in the muted colour', async () => {
    const wrapper = await mountSuspended(EmptyText, { slots: { default: () => 'No steps' } })
    expect(wrapper.get('p').classes()).toContain('ui-empty-text')
    expect(wrapper.text()).toBe('No steps')
  })

  const spoken = (element: Element): string => {
    const copy = element.cloneNode(true)
    if (!(copy instanceof Element)) return ''
    copy.querySelectorAll('[aria-hidden="true"]').forEach((hidden) => {
      hidden.remove()
    })
    return copy.textContent.trim()
  }

  it.each([undefined, null, '', '—'])(
    'draws the muted dash for a missing value and says that there is no value (%j)',
    async (value) => {
      const wrapper = await mountSuspended(EmptyText, { props: { as: 'span', value } })
      expect(wrapper.get('span.ui-empty-text').get('[aria-hidden="true"]').text()).toBe('—')
      expect(spoken(wrapper.get('.ui-empty-text').element)).toBe('no value')
    },
  )

  it('says other words for the dash where the caller knows why it is missing', async () => {
    const wrapper = await mountSuspended(EmptyText, { props: { as: 'span', label: 'Status not loaded' } })
    expect(spoken(wrapper.get('.ui-empty-text').element)).toBe('Status not loaded')
  })

  it.each([
    ['1.2.0', '1.2.0'],
    [0, '0'],
  ])('shows a value that is there as it is (%j)', async (value, shown) => {
    const wrapper = await mountSuspended(EmptyText, { props: { as: 'span', value } })
    expect(wrapper.find('.ui-empty-text').exists()).toBe(false)
    expect(wrapper.text()).toBe(shown)
  })

  it('takes no value as a table cell, where a value would be written without its cell', () => {
    type Props = InstanceType<typeof EmptyText>['$props']
    // @ts-expect-error a cell with a value would lose its td
    const cell: Props = { as: 'td', value: 'x' }
    expect(cell).toEqual({ as: 'td', value: 'x' })
  })
})
