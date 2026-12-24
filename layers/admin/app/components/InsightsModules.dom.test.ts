import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import type { InsightsManifest } from '#kestrel-admin/types/api'
import { boundaryCast } from '#kestrel/cast'
import { en } from '#kestrel-admin/i18n/en'
import manifestFixture from '../utils/__fixtures__/insights-manifest.json'
import InsightsModules from './InsightsModules.vue'

const manifest = boundaryCast<InsightsManifest>(manifestFixture, 'json')

describe('InsightsModules', () => {
  it('names the filter field independently of its placeholder', async () => {
    const wrapper = await mountSuspended(InsightsModules, { props: { manifest } })

    expect(wrapper.get('input').attributes('aria-label')).toBe(en['insights.filterLabel'])
  })

  it('announces the hit counter and the empty state after a filter change', async () => {
    const wrapper = await mountSuspended(InsightsModules, { props: { manifest } })
    const total = manifest.modules.length

    expect(wrapper.get('[role="status"]').text()).toBe(`${total} of ${total} modules`)

    await wrapper.get('input').setValue('zzz-no-match')
    expect(wrapper.get('[role="status"]').text()).toBe(`0 of ${total} modules`)
    expect(wrapper.get('.ui-empty .ui-empty__title').text()).toBe(en['insights.noModules'])
    expect(wrapper.find('table').exists()).toBe(false)
  })
})
