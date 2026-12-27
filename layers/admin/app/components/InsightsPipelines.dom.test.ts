import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it } from 'vitest'
import type { InsightsManifest, InsightsStats } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import InsightsPipelines from './InsightsPipelines.vue'

const manifest: InsightsManifest = {
  generatedAt: 0,
  core: { version: '1.0.0' },
  contracts: [],
  modules: [],
  steps: [],
  pipelines: [
    {
      name: 'media.get',
      steps: [
        {
          spec: 'media.readById',
          name: 'readById',
          module: 'media-default',
          description: { summary: '', reads: [], writes: [] },
        },
      ],
    },
  ],
  triggers: {
    http: [{ method: 'GET', path: '/admin/references/to/media/:id', pipeline: 'media.get' }],
    events: [{ event: 'media.viewed', pipeline: 'media.get' }],
    crons: [],
  },
  warnings: [],
}

const stats: InsightsStats = {
  generatedAt: 0,
  process: { pid: 1, startedAt: 0, uptimeMs: 0 },
  runs: { active: 0, total: 0, failed: 0, errors: 0 },
  pipelines: [],
  steps: [],
  groups: [],
  events: [],
  recentFailures: [],
}

describe('InsightsPipelines trigger chips', () => {
  const unregister: (() => void)[] = []

  afterEach(() => {
    unregister.splice(0).forEach((fn) => fn())
  })

  it('keeps a space-containing trigger label in one chip and wraps between chips on the shared cell class', async () => {
    unregister.push(registerEndpoint('/api/admin/insights/stats', { method: 'GET', handler: () => stats }))

    const wrapper = await mountSuspended(InsightsPipelines, { props: { manifest } })

    const row = wrapper.get('tbody tr')
    expect(row.findAll('td')).toHaveLength(6)
    const triggerCell = row.findAll('td')[2]!
    expect(triggerCell.classes()).toContain('insights-chip-cell')
    expect(triggerCell.find('.insights-chips').exists()).toBe(true)

    const chips = triggerCell.findAll('.insights-chips > .insights-chip')
    expect(chips).toHaveLength(2)

    const httpChip = chips[0]!
    expect(httpChip.text()).toBe('GET /admin/references/to/media/:id')
    expect(httpChip.attributes('title')).toBeUndefined()

    const eventChip = chips[1]!
    expect(eventChip.text()).toBe('media.viewed')
  })

  it('names the filter field independently of its placeholder', async () => {
    unregister.push(registerEndpoint('/api/admin/insights/stats', { method: 'GET', handler: () => stats }))

    const wrapper = await mountSuspended(InsightsPipelines, { props: { manifest } })

    expect(wrapper.get('input').attributes('aria-label')).toBe(en['insights.filterLabel'])
  })

  it('announces the hit counter and shows the empty state when the filter matches nothing', async () => {
    unregister.push(registerEndpoint('/api/admin/insights/stats', { method: 'GET', handler: () => stats }))

    const wrapper = await mountSuspended(InsightsPipelines, { props: { manifest } })
    expect(wrapper.get('[role="status"]').text()).toBe('1 of 1 pipeline')

    await wrapper.get('input').setValue('zzz-no-match')
    expect(wrapper.get('[role="status"]').text()).toBe('0 of 1 pipeline')
    expect(wrapper.get('.ui-empty .ui-empty__title').text()).toBe(en['insights.noPipelinesMatch'])
    expect(wrapper.find('table').exists()).toBe(false)
  })

  it("renders a pipeline's atomic group as a labelled group of chips", async () => {
    unregister.push(registerEndpoint('/api/admin/insights/stats', { method: 'GET', handler: () => stats }))

    const grouped: InsightsManifest = {
      ...manifest,
      pipelines: [
        {
          name: 'createPage',
          steps: [
            {
              spec: 'authn.requireUser',
              name: 'authn.requireUser',
              module: 'authn/multi',
              description: { summary: '', reads: [], writes: [] },
            },
            {
              spec: 'content.create:pages',
              name: 'content.create',
              module: 'content/default',
              description: { summary: '', reads: [], writes: [] },
              atomic: 1,
            },
            {
              spec: 'references.index:pages',
              name: 'references.index',
              module: 'references/default',
              description: { summary: '', reads: [], writes: [] },
              atomic: 1,
            },
            {
              spec: 'events.emit:page.created',
              name: 'events.emit',
              module: 'events/inmemory',
              description: { summary: '', reads: [], writes: [] },
            },
          ],
        },
      ],
      triggers: { http: [], events: [], crons: [] },
    }

    const wrapper = await mountSuspended(InsightsPipelines, { props: { manifest: grouped } })

    const stepCell = wrapper.get('tbody tr').findAll('td')[1]!
    const group = stepCell.get('.insights-chip-group')
    expect(group.attributes('role')).toBe('group')
    expect(group.attributes('aria-label')).toBeTruthy()
    expect(group.findAll('.insights-chip')).toHaveLength(2)
    expect(group.findAll('.insights-chip').map((chip) => chip.get('.insights-name').text())).toEqual([
      'content.create:pages',
      'references.index:pages',
    ])

    const chips = stepCell.findAll('.insights-chips > *')
    expect(chips[0]!.classes()).toContain('insights-chip')
    expect(chips[0]!.get('.insights-name').text()).toBe('authn.requireUser')
    expect(chips[2]!.get('.insights-name').text()).toBe('events.emit:page.created')
    expect(wrapper.get('.insights-pipelines__legend').text()).toBe(en['insights.pipelines.atomicLegend'])
  })

  it('keeps step chips out of the tab order and names their module for screen readers', async () => {
    unregister.push(registerEndpoint('/api/admin/insights/stats', { method: 'GET', handler: () => stats }))

    const wrapper = await mountSuspended(InsightsPipelines, { props: { manifest } })

    const chip = wrapper.get('tbody tr').findAll('td')[1]!.get('.insights-chip')
    expect(chip.attributes('title')).toBeUndefined()
    expect(chip.attributes('tabindex')).toBeUndefined()
    expect(chip.get('.insights-step-chip__sr').text()).toBe('(media-default)')
    expect(wrapper.findAll('tbody [tabindex]')).toHaveLength(0)
  })

  it('shows the module of every step as visible text once the modules switch is on', async () => {
    unregister.push(registerEndpoint('/api/admin/insights/stats', { method: 'GET', handler: () => stats }))

    const wrapper = await mountSuspended(InsightsPipelines, { props: { manifest } })
    expect(wrapper.find('.insights-step-chip__module').exists()).toBe(false)

    await wrapper.get('[role="switch"]').trigger('click')

    const chip = wrapper.get('tbody tr').findAll('td')[1]!.get('.insights-chip')
    expect(chip.get('.insights-step-chip__module').text()).toBe('media-default')
    expect(chip.find('.insights-step-chip__sr').exists()).toBe(false)
  })

  it('explains the dashed frame on screen only when a pipeline has an atomic group', async () => {
    unregister.push(registerEndpoint('/api/admin/insights/stats', { method: 'GET', handler: () => stats }))

    const wrapper = await mountSuspended(InsightsPipelines, { props: { manifest } })

    expect(wrapper.find('.insights-pipelines__legend').exists()).toBe(false)
  })
})
