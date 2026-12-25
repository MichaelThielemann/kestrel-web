import { mountSuspended } from '@nuxt/test-utils/runtime'
import { expect, it, onTestFinished } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import FactsBox from './FactsBox.vue'

it('shows one line per fact, keeps the details behind a button, and draws nothing without a fact', async () => {
  const wrapper = await mountSuspended(FactsBox, { props: { lines: ['One', 'Two'] } })
  onTestFinished(() => wrapper.unmount())
  expect(wrapper.findAll('p').map((line) => line.text())).toEqual(['One', 'Two'])
  expect(wrapper.find('button').exists()).toBe(false)

  await wrapper.setProps({ details: ['Why'] })
  const more = wrapper.get('button')
  expect(more.attributes('aria-label') ?? more.text()).toBe(en['list.factsMore'])
  expect(more.attributes('aria-expanded')).toBe('false')
  await more.trigger('click')
  expect(more.attributes('aria-expanded')).toBe('true')
  expect(wrapper.text()).toContain('Why')

  await wrapper.setProps({ lines: [] })
  expect(wrapper.find('.ui-alert').exists()).toBe(false)
})
