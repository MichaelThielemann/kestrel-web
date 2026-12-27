import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import type { InsightsManifest } from '#kestrel-admin/types/api'
import { boundaryCast } from '#kestrel/cast'
import { en } from '#kestrel-admin/i18n/en'
import InsightsTriggers from './InsightsTriggers.vue'

const manifestWith = (triggers: InsightsManifest['triggers']): InsightsManifest =>
  boundaryCast<InsightsManifest>({ modules: [], pipelines: [], triggers }, 'json')

describe('InsightsTriggers', () => {
  it('heads every kind of trigger like the panels of the other views', async () => {
    const wrapper = await mountSuspended(InsightsTriggers, {
      props: {
        manifest: manifestWith({
          http: [{ method: 'POST', path: '/login', pipeline: 'login' }],
          events: [{ event: 'auth.loggedIn', pipeline: 'auditAuth' }],
          crons: [{ expression: '0 3 * * *', pipeline: 'purge' }],
        }),
      },
    })

    expect(wrapper.findAll('.ui-panel__head h2').map((title) => title.text())).toEqual([
      en['insights.httpTriggers'],
      en['insights.eventTriggers'],
      en['insights.cronTriggers'],
    ])
    expect(wrapper.findAll('.ui-panel__body--flush tbody tr').map((row) => row.findAll('td')[0]!.text())).toEqual([
      'POST',
      'auth.loggedIn',
      '0 3 * * *',
    ])
  })

  it('shows the empty state for every kind of trigger that has none', async () => {
    const wrapper = await mountSuspended(InsightsTriggers, {
      props: { manifest: manifestWith({ http: [], events: [], crons: [] }) },
    })

    expect(wrapper.findAll('.ui-panel .ui-empty .ui-empty__title').map((title) => title.text())).toEqual([
      en['insights.noHttpTriggers'],
      en['insights.noEventTriggers'],
      en['insights.noCronTriggers'],
    ])
    expect(wrapper.find('table').exists()).toBe(false)
  })

  it('names the time zone the schedules are read in', async () => {
    const wrapper = await mountSuspended(InsightsTriggers, {
      props: {
        manifest: manifestWith({
          http: [],
          events: [],
          crons: [{ expression: '0 3 * * *', pipeline: 'purge', timezone: 'Europe/Berlin' }],
        }),
      },
    })

    expect(wrapper.find('.ui-panel__aside').text()).toBe(en['insights.cronZone'].replace('{zone}', 'Europe/Berlin'))
  })

  it('says that the schedules follow the server where no zone is named, and nothing without a schedule', async () => {
    const wrapper = await mountSuspended(InsightsTriggers, {
      props: {
        manifest: manifestWith({ http: [], events: [], crons: [{ expression: '0 3 * * *', pipeline: 'purge' }] }),
      },
    })
    const empty = await mountSuspended(InsightsTriggers, {
      props: { manifest: manifestWith({ http: [], events: [], crons: [] }) },
    })

    expect(wrapper.find('.ui-panel__aside').text()).toBe(en['insights.cronServerZone'])
    expect(empty.find('.ui-panel__aside').exists()).toBe(false)
  })
})
