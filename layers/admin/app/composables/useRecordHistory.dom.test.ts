import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import { computed, defineComponent, h } from 'vue'
import type { AdminCollection, SerializedField } from '#kestrel-admin/types/kestrel'
import { boundaryCast } from '#kestrel/cast'
import { en } from '#kestrel-admin/i18n/en'
import { useRecordHistory } from './useRecordHistory'

async function labelsOf(fields: Record<string, Partial<SerializedField>>): Promise<Record<string, string>> {
  let labels: Record<string, string> = {}
  await mountSuspended(
    defineComponent({
      setup() {
        labels = useRecordHistory({
          collection: 'pages',
          id: 'p1',
          def: computed(() => boundaryCast<AdminCollection>({ name: 'pages', fields }, 'json')),
          editor: () => null,
        }).fieldLabels.value
        return () => h('div')
      },
    }),
  )
  return labels
}

describe('the field names of the version history', () => {
  it('name the block aliases in the language of the admin, unless the site names them', async () => {
    expect(
      await labelsOf({
        title: { type: 'text', label: 'Title' },
        slug: { type: 'slug' },
        blockAliases: { type: 'json' },
      }),
    ).toEqual({ title: 'Title', slug: 'Slug', blockAliases: en['blocks.aliasesLabel'] })
    expect(await labelsOf({ blockAliases: { type: 'json', label: 'Editor names' } })).toEqual({
      blockAliases: 'Editor names',
    })
  })

  it('head the SEO area as the form does', async () => {
    expect(await labelsOf({ seo: { type: 'json', label: 'SEO' } })).toEqual({ seo: en['seo.sectionLabel'] })
  })
})
