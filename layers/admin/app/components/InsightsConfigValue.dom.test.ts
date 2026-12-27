import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { InsightsConfigVariable } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import InsightsConfigValue from './InsightsConfigValue.vue'

function variable(patch: Partial<InsightsConfigVariable> = {}): InsightsConfigVariable {
  return { path: 'a.b', type: 'string', required: false, secret: false, set: true, ...patch }
}

describe('InsightsConfigValue', () => {
  it('shows a lock and the redacted text instead of a secret value', async () => {
    const wrapper = await mountSuspended(InsightsConfigValue, {
      props: { variable: variable({ secret: true, value: 'hunter2' }) },
    })

    expect(wrapper.text()).toContain(en['insights.redacted'])
    expect(wrapper.text()).not.toContain('hunter2')
    expect(wrapper.get('svg').attributes('data-icon')).toBe('lock')
    expect(wrapper.find('button').exists()).toBe(false)
  })

  it('treats a backend-flagged redaction the same way', async () => {
    const wrapper = await mountSuspended(InsightsConfigValue, {
      props: { variable: variable({ redacted: true, value: 'hunter2' }) },
    })

    expect(wrapper.text()).toContain(en['insights.redacted'])
    expect(wrapper.text()).not.toContain('hunter2')
  })

  it('renders a dash when the backend sends no value', async () => {
    const wrapper = await mountSuspended(InsightsConfigValue, { props: { variable: variable() } })

    expect(wrapper.text()).toBe('—no value')
    expect(wrapper.find('button').exists()).toBe(false)
  })

  it('renders a short value without a copy button and without a native title', async () => {
    const wrapper = await mountSuspended(InsightsConfigValue, { props: { variable: variable({ value: 'short' }) } })

    const text = wrapper.get('.insights-value__text')
    expect(text.text()).toBe('"short"')
    expect(text.attributes('title')).toBeUndefined()
    expect(wrapper.find('button').exists()).toBe(false)
  })

  it('offers a copy button for a long value', async () => {
    const long = 'x'.repeat(200)
    const wrapper = await mountSuspended(InsightsConfigValue, { props: { variable: variable({ value: long }) } })

    expect(wrapper.get('.insights-value__text').text()).toBe(JSON.stringify(long))
    expect(wrapper.get('button').attributes('aria-label')).toBe(
      (en['insights.copyValue'] ?? '').replace('{path}', 'a.b'),
    )
  })

  it('renders the default when asked for that field', async () => {
    const wrapper = await mountSuspended(InsightsConfigValue, {
      props: { variable: variable({ default: 'inherited', value: 'set' }), field: 'default' },
    })

    expect(wrapper.get('.insights-value__text').text()).toBe('"inherited"')
  })

  it('offers a line break only after a comma, colon, slash or dot, and keeps the copied text whole', async () => {
    const value = { 'authn.confirmPassword': true, mode: 'a/b' }
    const wrapper = await mountSuspended(InsightsConfigValue, {
      props: { variable: variable({ type: 'object', value }) },
    })

    const text = wrapper.get('.insights-value__text')
    expect(text.text()).toBe(JSON.stringify(value))
    expect(text.findAll('wbr').length).toBeGreaterThan(2)
    expect(text.findAll('.insights-value__part').map((part) => part.text())).toEqual([
      '{"authn.',
      'confirmPassword":',
      'true,',
      '"mode":',
      '"a/',
      'b"}',
    ])
  })

  it('keeps an address in quotes together and offers no break inside a word that fits its cell', async () => {
    const value = { publicPath: '/media', omitHiddenBlocks: ['body'], home: 'https://example.org' }
    const wrapper = await mountSuspended(InsightsConfigValue, {
      props: { variable: variable({ type: 'object', value }) },
    })

    const text = wrapper.get('.insights-value__text')
    expect(text.text()).toBe(JSON.stringify(value))
    const parts = text.findAll('.insights-value__part').map((part) => part.text())
    expect(parts).toContain('"/media",')
    expect(parts).toContain('"omitHiddenBlocks":')
    expect(parts).toContain('"https://example.')
  })

  describe('clamped to one line', () => {
    afterEach(() => {
      vi.restoreAllMocks()
    })

    it('has no expand button while the value fits', async () => {
      const wrapper = await mountSuspended(InsightsConfigValue, {
        props: { variable: variable({ value: 'short' }), clamp: true },
      })

      expect(wrapper.get('.insights-value__text').classes()).toContain('insights-value__text--clamp')
      expect(wrapper.find('[aria-expanded]').exists()).toBe(false)
    })

    it('expands and collapses a clipped value with a named, state-bearing button', async () => {
      vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(400)
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(120)
      const wrapper = await mountSuspended(InsightsConfigValue, {
        props: { variable: variable({ type: 'array', value: ['one', 'two', 'three', 'four', 'five'] }), clamp: true },
      })

      const button = wrapper.get('[aria-expanded]')
      expect(button.attributes('aria-expanded')).toBe('false')
      expect(button.attributes('aria-label')).toBe((en['insights.expandValue'] ?? '').replace('{path}', 'a.b'))
      await button.trigger('click')

      const open = wrapper.get('[aria-expanded]')
      expect(open.attributes('aria-expanded')).toBe('true')
      expect(open.attributes('aria-label')).toBe((en['insights.collapseValue'] ?? '').replace('{path}', 'a.b'))
      expect(wrapper.get('.insights-value__text').classes()).not.toContain('insights-value__text--clamp')
    })
  })
})
