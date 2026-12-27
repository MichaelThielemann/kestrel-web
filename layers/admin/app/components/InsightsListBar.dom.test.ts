import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import type { InsightsManifest } from '#kestrel-admin/types/api'
import { boundaryCast } from '#kestrel/cast'
import { en } from '#kestrel-admin/i18n/en'
import manifestFixture from '../utils/__fixtures__/insights-manifest.json'
import InsightsConfig from './InsightsConfig.vue'
import InsightsModules from './InsightsModules.vue'
import InsightsPipelines from './InsightsPipelines.vue'

const manifest = boundaryCast<InsightsManifest>(manifestFixture, 'json')

describe('the bar over the lists of the insights', () => {
  it.each([
    ['config', InsightsConfig, 'insights.configFilterLabel', 'insights.config.searchPlaceholder'],
    ['modules', InsightsModules, 'insights.filterLabel', 'insights.modulesSearchPlaceholder'],
    ['pipelines', InsightsPipelines, 'insights.filterLabel', 'insights.pipelinesSearchPlaceholder'],
  ] as const)(
    'is the same over the %s: one search that says what it looks for, and the count at the end',
    async (_name, list, label, placeholder) => {
      const wrapper = await mountSuspended(list, { props: { manifest } })

      const bar = wrapper.get('.insights-bar')
      const search = bar.get('.insights-bar__search input')
      expect(search.attributes('aria-label')).toBe(en[label])
      expect(search.attributes('placeholder')).toBe(en[placeholder])
      expect(bar.element.lastElementChild).toBe(bar.get('.insights-bar__count[role="status"]').element)
      wrapper.unmount()
    },
  )
})
