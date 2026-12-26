import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, vi } from 'vitest'
import { defineComponent, h, provide, ref } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import { editorFormContextKey, type EditorFormContext } from '../utils/editor-form-context'
import EditorRefusal from './EditorRefusal.vue'

describe('EditorRefusal', () => {
  it('offers the jump to the first marked block where the notice names no place', async () => {
    const wrapper = await mountSuspended(EditorRefusal, { props: { places: [], blocked: false, error: 'A block was refused.', jumps: true } })

    await wrapper.get('.editor__error-action').trigger('click')

    expect(wrapper.emitted('reveal')).toHaveLength(1)
  })

  it('leads from the link of a place that is not on screen to the next one that is', async () => {
    const places = ['First', 'Circle', 'Title'].map((label) => ({ label, pointer: `/${label.toLowerCase()}` }))
    const error = { message: 'Not saved.', lines: places.map(({ label }) => `${label}: Too long.`), places }
    const cell = (name: string) => h('div', { 'data-field-key': name }, [h('input', { id: name })])
    const Host = defineComponent({
      setup() {
        provide(editorFormContextKey, boundaryCast<EditorFormContext>({ blocksField: ref(''), values: {}, canWrite: ref(false) }, 'host'))
        return () => h('form', [h(EditorRefusal, { places: [], blocked: false, error, jumps: true }), cell('first'), cell('title')])
      },
    })
    const wrapper = await mountSuspended(Host, { attachTo: document.body })

    await wrapper.findAll('.editor__error-text a').find((link) => link.text() === 'Circle')!.trigger('click')

    await vi.waitFor(() => expect(document.activeElement?.id).toBe('title'), 3000)
    wrapper.unmount()
  })
})
