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
})
