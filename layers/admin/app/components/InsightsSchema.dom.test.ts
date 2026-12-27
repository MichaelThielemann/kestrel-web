import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import InsightsSchema from './InsightsSchema.vue'

describe('schema of a module', () => {
  it('marks a required key in the tone of the configuration table', async () => {
    const wrapper = await mountSuspended(InsightsSchema, {
      props: { schema: { type: 'object', properties: { root: { type: 'string' } }, required: ['root'] } },
    })
    const badge = wrapper.get('.ui-badge')
    expect(badge.text()).toBe(en['insights.schemaRequired'])
    expect(badge.attributes('data-tone')).toBe('strong')
  })
})
