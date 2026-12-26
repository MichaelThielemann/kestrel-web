import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h, provide, reactive, ref } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import { interpolate } from '#kestrel-admin/composables/useT'
import type { LimitPlace } from '../composables/useEditFormValidation'
import { editorFormContextKey, type EditorFormContext } from '../utils/editor-form-context'
import EditorRefusal from './EditorRefusal.vue'

vi.mock('../composables/useMissingReferences', async () => {
  const { ref: held } = await import('vue')
  return { useMissingReferences: () => held([]) }
})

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
        provide(editorFormContextKey, boundaryCast<EditorFormContext>({ blocksField: ref(''), fields: ref({}), renderable: ref({}), values: {}, canWrite: ref(false) }, 'host'))
        return () => h('form', [h(EditorRefusal, { places: [], blocked: false, error, jumps: true }), cell('first'), cell('title')])
      },
    })
    const wrapper = await mountSuspended(Host, { attachTo: document.body })

    await wrapper.findAll('.editor__error-text a').find((link) => link.text() === 'Circle')!.trigger('click')

    await vi.waitFor(() => expect(document.activeElement?.id).toBe('title'), 3000)
    wrapper.unmount()
  })

  it('links only to the places the form shows, and offers a way out of the others', async () => {
    const field = (label: string): SerializedField => ({ type: 'media', single: true, required: false, unique: false, label })
    const fields = { photo: field('Photo'), cover: field('Cover'), teaser: { ...field('Teaser'), single: undefined } }
    const wrong = (name: string, where: string): LimitPlace => ({ key: `/${name}/type`, where, message: 'Not an image.', field: name, fieldLabel: where, place: `/${name}`, pointer: `/${name}`, hiddenBy: [], kind: 'type', blocking: true, references: [{ path: [name], field: fields.cover, target: 'media', id: 'plan', accept: ['image/*'], pointer: `/${name}`, carrier: name }] })
    const context = boundaryCast<EditorFormContext>({ fields: ref(fields), renderable: computed(() => ({ photo: fields.photo })), values: reactive({ photo: 'plan', cover: 'plan', teaser: ['plan', 'photo'] }), errors: reactive({}), baselineGeneration: ref(0), blocksField: computed(() => ''), canWrite: ref(true) }, 'host')
    const wrapper = await mountSuspended(EditorRefusal, { props: { places: [wrong('photo', 'Photo'), wrong('cover', 'Cover'), wrong('teaser', 'Teaser')], blocked: true, jumps: false }, global: { provide: { [editorFormContextKey]: context } } })

    expect(wrapper.findAll('a.ui-place-link').map((link) => link.text())).toEqual(['Photo'])
    expect(wrapper.findAll('.editor__unshown-field').map((row) => row.text())).toEqual(['Cover: Not an image.', 'Teaser: Not an image.'])
    expect(wrapper.findAll('.editor__unshown button').map((button) => button.text())).toEqual([interpolate(en['editor.unshown.empty'], { field: 'Cover' }), interpolate(en['editor.unshown.remove.wrong_one'], { field: 'Teaser' })])
    wrapper.unmount()
  })
})
