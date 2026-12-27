import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import type { VueWrapper } from '@vue/test-utils'
import type { InsightsManifest, InsightsModule } from '#kestrel-admin/types/api'
import { boundaryCast } from '#kestrel/cast'
import { en } from '#kestrel-admin/i18n/en'
import manifestFixture from '../utils/__fixtures__/insights-manifest.json'
import InsightsConfig from './InsightsConfig.vue'

const base = boundaryCast<InsightsManifest>(manifestFixture, 'json')

function moduleWith(name: string, variables: InsightsModule['config']['variables']): InsightsModule {
  return {
    name,
    use: name,
    version: null,
    provides: [],
    requires: [],
    optional: [],
    emits: [],
    config: { schema: {}, variables },
    steps: [],
    eventHook: false,
    atomicScope: false,
  }
}

const manifest: InsightsManifest = {
  ...base,
  modules: [
    moduleWith('blobstore/filesystem', [
      {
        path: 'root',
        type: 'string',
        required: true,
        secret: false,
        set: true,
        status: 'set',
        value: '/var/lib/kestrel',
        redacted: false,
      },
      { path: 'bucket', type: 'string', required: true, secret: false, set: false, status: 'missing' },
    ]),
    moduleWith('authn/multi', [
      {
        path: 'sessionSecret',
        type: 'string',
        required: true,
        secret: true,
        set: true,
        status: 'set',
        value: null,
        redacted: true,
      },
      {
        path: 'sessionTtlSeconds',
        type: 'integer',
        required: false,
        secret: false,
        set: false,
        status: 'default',
        source: 'preset',
        default: 86400,
        value: 86400,
      },
      { path: 'label', type: 'string', required: false, secret: false, set: false, status: 'missing' },
    ]),
    moduleWith('events/inmemory', []),
  ],
}

function paths(wrapper: VueWrapper): string[] {
  return wrapper.findAll('tbody tr').map((row) => row.get('code').text())
}

describe('InsightsConfig', () => {
  it('lists the variables of all modules in one table, required values that are missing first', async () => {
    const wrapper = await mountSuspended(InsightsConfig, { props: { manifest } })

    expect(wrapper.findAll('table')).toHaveLength(1)
    expect(wrapper.findAll('th').map((h) => h.text())).toEqual([
      en['insights.colModule'],
      en['insights.config.colKey'],
      en['insights.colDefault'],
      en['insights.config.colSet'],
      en['insights.colStatus'],
    ])
    expect(paths(wrapper)).toEqual(['bucket', 'sessionTtlSeconds', 'sessionSecret', 'label', 'root'])
    const first = wrapper.get('tbody tr')
    expect(first.classes()).toContain('insights-config-table__row--danger')
    expect(first.get('a').attributes('href')).toBe('/admin/insights/modules/blobstore/filesystem')
    expect(first.text()).toContain(en['insights.config.statusMissing'])
  })

  it('marks required keys and shows the type next to the key', async () => {
    const wrapper = await mountSuspended(InsightsConfig, { props: { manifest } })

    const row = wrapper.findAll('tbody tr').find((r) => r.get('code').text() === 'root')!
    expect(row.get('.insights-config-table__required').text()).toBe(en['insights.config.required'])
    expect(row.get('.insights-config-table__type').text()).toBe('string')
    const optional = wrapper.findAll('tbody tr').find((r) => r.get('code').text() === 'label')!
    expect(optional.find('.insights-config-table__required').exists()).toBe(false)
  })

  it('marks a default in force as neutral, not as a notice', async () => {
    const wrapper = await mountSuspended(InsightsConfig, { props: { manifest } })

    const row = wrapper.findAll('tbody tr').find((r) => r.get('code').text() === 'sessionTtlSeconds')!
    expect(row.get('.insights-config-table__status .ui-badge').attributes('data-variant')).toBe('muted')
  })

  it('shows the effective value and never a redacted one', async () => {
    const wrapper = await mountSuspended(InsightsConfig, { props: { manifest } })

    expect(wrapper.text()).toContain('"/var/lib/kestrel"')
    expect(wrapper.text()).toContain(en['insights.redacted'])
  })

  it('shows an active default as not set, with the source in the status', async () => {
    const wrapper = await mountSuspended(InsightsConfig, { props: { manifest } })

    const row = wrapper.findAll('tbody tr').find((r) => r.get('code').text() === 'sessionTtlSeconds')!
    const cells = row.findAll('td')
    expect(cells[2]!.text()).toContain('86400')
    expect(cells[3]!.text()).toBe(en['insights.config.notSet'])
    expect(cells[4]!.text()).toBe('Default active · Preset')
  })

  it('shows a value the preset supplies as the default in effect, never as a set value', async () => {
    const preset: InsightsManifest = {
      ...base,
      modules: [
        moduleWith('content/default', [
          {
            path: 'types',
            type: 'record',
            required: true,
            secret: false,
            set: false,
            status: 'default',
            source: 'preset',
            default: 3,
            value: 90,
          },
          {
            path: 'hash',
            type: 'string',
            required: false,
            secret: true,
            set: false,
            status: 'default',
            source: 'preset',
            redacted: true,
          },
        ]),
      ],
    }
    const wrapper = await mountSuspended(InsightsConfig, { props: { manifest: preset } })

    const rows = wrapper.findAll('tbody tr').map((r) => r.findAll('td').map((c) => c.text()))
    expect(rows[0]![2]).toBe('90')
    expect(rows[0]![3]).toBe(en['insights.config.notSet'])
    expect(rows[1]![2]).toContain(en['insights.redacted'])
    expect(rows[1]![3]).toBe(en['insights.config.notSet'])
  })

  it('shows a set value in the set column and the declared default beside it', async () => {
    const set: InsightsManifest = {
      ...base,
      modules: [
        moduleWith('content/default', [
          {
            path: 'limit',
            type: 'integer',
            required: false,
            secret: false,
            set: true,
            status: 'set',
            default: 3,
            value: 5,
          },
        ]),
      ],
    }
    const wrapper = await mountSuspended(InsightsConfig, { props: { manifest: set } })

    const cells = wrapper.findAll('tbody tr')[0]!.findAll('td')
    expect(cells[2]!.text()).toBe('3')
    expect(cells[3]!.text()).toBe('5')
  })

  it('says there are no variables at all, not that none match, when no module declares one', async () => {
    const none: InsightsManifest = { ...base, modules: [moduleWith('events/inmemory', [])] }
    const wrapper = await mountSuspended(InsightsConfig, { props: { manifest: none } })

    expect(wrapper.text()).toContain(en['insights.config.noVariables'])
    expect(wrapper.text()).not.toContain(en['insights.noConfigVariables'])
    expect(wrapper.find('.insights-config-tab__bar').exists()).toBe(false)
    expect(wrapper.find('input').exists()).toBe(false)
  })

  it('counts every status in the segments and filters by them', async () => {
    const wrapper = await mountSuspended(InsightsConfig, { props: { manifest } })

    const segments = wrapper.findAll('.ui-btngroup__item')
    expect(segments.map((s) => s.text().replace(/\s+/g, ' '))).toEqual([
      'All 5',
      'Not OK 1',
      'Default active 1',
      'OK 3',
    ])
    expect(segments[0]!.attributes('aria-pressed')).toBe('true')

    await segments[1]!.trigger('click')
    expect(paths(wrapper)).toEqual(['bucket'])
    expect(wrapper.get('[role="status"]').text()).toBe('1 of 5 variables')

    await segments[2]!.trigger('click')
    expect(paths(wrapper)).toEqual(['sessionTtlSeconds'])

    await segments[3]!.trigger('click')
    expect(paths(wrapper)).toEqual(['sessionSecret', 'label', 'root'])
  })

  it('keeps one segment pressed when the pressed one is clicked again', async () => {
    const wrapper = await mountSuspended(InsightsConfig, { props: { manifest } })
    const segments = wrapper.findAll('.ui-btngroup__item')

    await segments[1]!.trigger('click')
    await segments[1]!.trigger('click')

    expect(wrapper.findAll('.ui-btngroup__item')[1]!.attributes('aria-pressed')).toBe('true')
    expect(paths(wrapper)).toEqual(['bucket'])
  })

  it('searches module, key and value, and counts the segments within the search', async () => {
    const wrapper = await mountSuspended(InsightsConfig, { props: { manifest } })
    const input = wrapper.get('input')

    await input.setValue('var/lib')
    expect(paths(wrapper)).toEqual(['root'])
    expect(wrapper.findAll('.ui-btngroup__item').map((s) => s.text().replace(/\s+/g, ' '))).toEqual([
      'All 1',
      'Not OK 0',
      'Default active 0',
      'OK 1',
    ])

    await input.setValue('authn')
    expect(paths(wrapper)).toEqual(['sessionTtlSeconds', 'sessionSecret', 'label'])

    await input.setValue('nothing-matches')
    expect(wrapper.find('table').exists()).toBe(false)
    expect(wrapper.text()).toContain(en['insights.noConfigVariables'])
  })

  it('names the search field and announces the hit counter as a status', async () => {
    const wrapper = await mountSuspended(InsightsConfig, { props: { manifest } })

    expect(wrapper.get('input').attributes('aria-label')).toBe(en['insights.configFilterLabel'])
    expect(wrapper.get('[role="status"]').text()).toBe('5 of 5 variables')
    await wrapper.get('input').setValue('authn')
    expect(wrapper.get('[role="status"]').text()).toBe('3 of 5 variables')
  })

  it('names the status filter and gives its explanation behind a help button', async () => {
    const wrapper = await mountSuspended(InsightsConfig, { props: { manifest } })

    expect(wrapper.get('.ui-btngroup').attributes('aria-label')).toBe(en['insights.config.statusFilter'])
    const help = wrapper.get('.ui-field-help')
    expect(help.attributes('aria-label')).toBe(`Help for ${en['insights.config.statusFilter']}`)
    expect(wrapper.text()).not.toContain(en['insights.config.statusFilterHelp'])
  })

  it('preselects the module from the route query', async () => {
    const wrapper = await mountSuspended(InsightsConfig, { props: { manifest }, route: '/?module=authn/multi' })

    expect(paths(wrapper)).toEqual(['sessionTtlSeconds', 'sessionSecret', 'label'])
    expect(wrapper.get('.ui-select__value').text()).toBe('authn/multi')
  })

  it('keeps the modules without config behind a collapsed disclosure', async () => {
    const wrapper = await mountSuspended(InsightsConfig, { props: { manifest } })

    const toggle = wrapper.get('.insights-config-tab__rest button')
    expect(toggle.attributes('aria-expanded')).toBe('false')
    expect(toggle.attributes('aria-controls')).toBe('insights-config-without')
    expect(wrapper.get('#insights-config-without').attributes('style')).toContain('display: none')

    await toggle.trigger('click')
    expect(wrapper.get('.insights-config-tab__rest button').attributes('aria-expanded')).toBe('true')
    expect(wrapper.get('#insights-config-without').text()).toContain('events/inmemory')
  })

  it('counts the modules without config and the variables in the singular and the plural', async () => {
    const one = await mountSuspended(InsightsConfig, { props: { manifest } })
    expect(one.get('.insights-config-tab__rest button').text()).toBe('1 module without config')
    one.unmount()

    const two = { ...manifest, modules: [...manifest.modules, moduleWith('events/other', [])] }
    const many = await mountSuspended(InsightsConfig, { props: { manifest: two } })
    expect(many.get('.insights-config-tab__rest button').text()).toBe('2 modules without config')
    many.unmount()

    const single = {
      ...manifest,
      modules: [
        moduleWith('only', [
          { path: 'a', type: 'string', required: false, secret: false, set: true, status: 'set', value: 'x' },
        ]),
      ],
    }
    const counted = await mountSuspended(InsightsConfig, { props: { manifest: single } })
    expect(counted.get('.insights-bar__count').text()).toBe('1 of 1 variable')
  })
})
