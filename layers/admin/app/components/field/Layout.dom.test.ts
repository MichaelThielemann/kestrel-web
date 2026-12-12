import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import Layout from './Layout.vue'

const slug: FieldDef = { type: 'text', required: true, unique: false, label: 'Slug' }
const choice = (options: Partial<{ multiple: boolean; display: 'select' | 'buttons' }> = {}): FieldDef => ({
  type: 'choice',
  required: true,
  unique: false,
  label: 'Status',
  options: { choices: [{ value: 'draft', label: 'Entwurf' }, { value: 'published', label: 'Veröffentlicht' }], ...options },
})

async function columns(status: FieldDef): Promise<string | undefined> {
  const wrapper = await mountSuspended(Layout, {
    props: { layout: [{ kind: 'row', fields: ['slug', 'status'], tracks: [2, 1] }], fields: { slug, status }, values: { slug: 'start', status: 'published' }, locale: 'de' },
  })
  const style = wrapper.get('.ui-field-row').attributes('style')
  wrapper.unmount()
  return /--ui-field-cols:\s*([^;]+)/.exec(style ?? '')?.[1]?.trim()
}

describe('the columns of a field row', () => {
  it('give a single choice room for its longest label and its select chrome, at most half the row, in edit and view-only alike', async () => {
    expect(await columns(choice())).toBe('2fr minmax(min(19ch, 50%), 1fr)')
  })

  it('keep plain fractions for choices shown as buttons or as a multiple choice', async () => {
    expect(await columns(choice({ display: 'buttons' }))).toBe('2fr 1fr')
    expect(await columns(choice({ multiple: true }))).toBe('2fr 1fr')
  })
})
