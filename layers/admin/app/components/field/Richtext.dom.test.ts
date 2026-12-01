import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import FieldRichtext from './Richtext.vue'

async function mountField(field: FieldDef) {
  const wrapper = await mountSuspended(FieldRichtext, {
    props: { field, name: 'Body', locale: 'en', modelValue: '<p>x</p>', id: 'body' },
    attachTo: document.body,
  })
  onTestFinished(() => wrapper.unmount())
  await vi.waitFor(() => expect(wrapper.find('.ProseMirror').exists()).toBe(true))
  return wrapper
}

const blockOptions = (wrapper: Awaited<ReturnType<typeof mountField>>) => wrapper.findAll('.ui-rt-toolbar select option').map((option) => option.text())
const labels = (wrapper: Awaited<ReturnType<typeof mountField>>) => wrapper.findAll('.ui-rt-toolbar button').map((button) => button.attributes('aria-label'))

describe('field/Richtext options', () => {
  it('limits the editor to the headings and formats of the field', async () => {
    const wrapper = await mountField({ type: 'richtext', options: { headings: [2, 3], formats: ['bold', 'link'] } })
    expect(blockOptions(wrapper)).toEqual(['Paragraph', 'Heading 2', 'Heading 3'])
    expect(labels(wrapper)).toEqual(['Bold', 'Link', 'Internal link', 'Clear formatting', 'Undo', 'Redo'])
  })

  it('keeps the full editor for a field without options', async () => {
    const wrapper = await mountField({ type: 'richtext' })
    expect(blockOptions(wrapper)).toHaveLength(7)
    expect(labels(wrapper)).toContain('Highlight')
  })

  it('ignores options of another shape', async () => {
    const wrapper = await mountField(boundaryCast<FieldDef>({ type: 'richtext', options: { headings: 'h2', formats: 7 } }, 'host'))
    expect(blockOptions(wrapper)).toHaveLength(7)
  })
})
