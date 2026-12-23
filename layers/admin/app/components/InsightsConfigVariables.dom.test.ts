import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, vi } from 'vitest'
import type { InsightsConfigVariable } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import InsightsConfigVariables from './InsightsConfigVariables.vue'


const variables: InsightsConfigVariable[] = [
  { path: 'set.explicit', type: 'string', required: true, secret: false, set: true, status: 'set' },
  { path: 'default.explicit', type: 'string', required: true, default: 'inherited', secret: false, set: false, status: 'default' },
  { path: 'missing.required', type: 'string', required: true, secret: false, set: false, status: 'missing' },
  { path: 'missing.optional', type: 'string', required: false, secret: false, set: false, status: 'missing' },
  { path: 'set.fallback', type: 'string', required: true, secret: false, set: true },
  { path: 'missing.fallback', type: 'string', required: true, secret: false, set: false },
]

describe('InsightsConfigVariables', () => {
  it('renders set, default and missing status rows, including the pre-status fallback', async () => {
    const wrapper = await mountSuspended(InsightsConfigVariables, { props: { variables } })

    const rows = wrapper.findAll('tbody tr')
    expect(rows).toHaveLength(variables.length)

    const pill = (row: (typeof rows)[number]) => row.get('.insights-config__status .ui-badge')

    expect(pill(rows[0]!).attributes('data-variant')).toBe('success')
    expect(rows[0]!.text()).toContain(en['insights.set'])

    expect(pill(rows[1]!).attributes('data-variant')).toBe('muted')
    expect(rows[1]!.text()).toContain(en['insights.config.statusDefault'])
    expect(pill(rows[1]!).attributes('title')).toBeUndefined()
    expect(pill(rows[1]!).attributes('tabindex')).toBe('0')
    expect(pill(rows[0]!).attributes('tabindex')).toBeUndefined()

    expect(pill(rows[2]!).attributes('data-variant')).toBe('danger')
    expect(rows[2]!.text()).toContain(en['insights.notSet'])

    expect(pill(rows[3]!).attributes('data-variant')).toBe('muted')
    expect(rows[3]!.text()).toContain(en['insights.notSet'])

    expect(pill(rows[4]!).attributes('data-variant')).toBe('success')
    expect(rows[4]!.text()).toContain(en['insights.set'])

    expect(pill(rows[5]!).attributes('data-variant')).toBe('danger')
    expect(rows[5]!.text()).toContain(en['insights.notSet'])
  })

  it('shows the effective value and keeps a redacted one hidden', async () => {
    const withValues: InsightsConfigVariable[] = [
      { path: 'root', type: 'string', required: true, secret: false, set: true, status: 'set', value: '/var/lib/kestrel', default: '/tmp', redacted: false },
      { path: 'sessionSecret', type: 'string', required: true, secret: true, set: true, status: 'set', value: null, redacted: true },
    ]
    const wrapper = await mountSuspended(InsightsConfigVariables, { props: { variables: withValues } })

    const cells = wrapper.findAll('tbody tr')[0]!.findAll('td')
    expect(cells[3]!.text()).toBe('"/var/lib/kestrel"')
    expect(cells[4]!.text()).toBe('"/tmp"')

    const secretRow = wrapper.findAll('tbody tr')[1]!
    expect(secretRow.findAll('td')[3]!.text()).toBe(en['insights.redacted'])
    expect(secretRow.text()).not.toContain('hunter')
  })

  it('names the table after the given heading', async () => {
    const wrapper = await mountSuspended(InsightsConfigVariables, { props: { variables, labelledBy: 'heading-id', scroll: false } })

    expect(wrapper.get('table').attributes('aria-labelledby')).toBe('heading-id')
  })

  it('scrolls the table horizontally rather than shrinking it, like every other admin table', async () => {
    const wrapper = await mountSuspended(InsightsConfigVariables, { props: { variables } })
    const scrollAncestor = wrapper.get('table').element.closest('.ui-table-scroll__region')
    expect(scrollAncestor).not.toBeNull()
  })

  it('shows the status as a pill with a dot and its label in every row, the set state included', async () => {
    const wrapper = await mountSuspended(InsightsConfigVariables, { props: { variables } })
    const pills = wrapper.findAll('tbody tr').map((row) => row.get('.insights-config__status .ui-badge'))
    expect(pills).toHaveLength(variables.length)
    expect(pills[0]!.find('.ui-badge__dot').exists()).toBe(true)
    expect(pills[0]!.text()).toBe(en['insights.set'])
    expect(pills[2]!.find('.ui-badge__icon').exists()).toBe(true)
    expect(pills[1]!.find('.ui-badge__icon').exists()).toBe(true)
    expect(pills[1]!.find('.ui-badge__dot').exists()).toBe(false)
  })

  it('keeps a short scalar value (number, boolean, enum) on one line instead of breaking it apart', async () => {
    const scalar: InsightsConfigVariable[] = [
      { path: 'busyTimeoutMs', type: 'integer', required: false, secret: false, set: true, status: 'set', value: 20000 },
    ]
    const wrapper = await mountSuspended(InsightsConfigVariables, { props: { variables: scalar } })
    const valueCell = wrapper.findAll('tbody tr')[0]!.findAll('td')[3]!
    expect(valueCell.classes()).not.toContain('insights-config__value--wrap')
  })

  it('gives the embedded (non-sticky) table its own horizontal scroll region, separate from the page vertical scroll', async () => {
    const wrapper = await mountSuspended(InsightsConfigVariables, { props: { variables, labelledBy: 'heading-id', scroll: false } })
    const region = wrapper.get('table').element.closest('[role="region"]')
    expect(region).not.toBeNull()
    expect(region?.getAttribute('tabindex')).toBe('0')
    expect(region?.getAttribute('aria-labelledby')).toBe('heading-id')
    expect(region?.closest('.ui-table-scroll')).toBeNull()
  })

  it('falls back to a generic label on the scroll region when no heading is given to label it', async () => {
    const wrapper = await mountSuspended(InsightsConfigVariables, { props: { variables, scroll: false } })
    const region = wrapper.get('table').element.closest('[role="region"]')
    expect(region?.getAttribute('aria-label')).toBe(en['insights.configScrollRegion'])
  })

  it('names the source of a value a preset supplied, in the same neutral pill as any other default', async () => {
    const fromPreset: InsightsConfigVariable[] = [
      { path: 'dependencies.render', type: 'enum', required: false, secret: false, set: false, status: 'default', source: 'preset', default: 'background' },
    ]
    const wrapper = await mountSuspended(InsightsConfigVariables, { props: { variables: fromPreset }, attachTo: document.body })
    const row = wrapper.findAll('tbody tr')[0]!
    const pill = row.get('.insights-config__status .ui-badge')

    expect(pill.attributes('data-variant')).toBe('muted')
    expect(row.text()).toContain(en['insights.config.statusDefaultFrom'].replace('{source}', en['insights.source.preset']))
    await pill.trigger('focus')
    await vi.waitFor(() => expect(document.body.querySelector('.ui-tooltip')?.textContent).toContain('Value the Preset supplies'))
    wrapper.unmount()
  })
})
