import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, nextTick, reactive, ref } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import { interpolate, useT } from '#kestrel-admin/composables/useT'
import type { LimitPlace } from '../composables/useEditFormValidation'
import type { MissingPlace } from '../composables/useMissingReferences'
import { editorFormContextKey, type EditorFormContext } from '../utils/editor-form-context'
import { mediaTypeFieldText, mediaTypeText } from '../utils/media-type-text'
import EditorUnshownFields from './EditorUnshownFields.vue'

const admin = vi.hoisted(() => ({ value: false }))
vi.mock('../utils/reason-text', async (original) => ({ ...(await original<object>()), seesServerDetail: () => admin.value }))

const field = (label: string, extra: Partial<SerializedField> = {}): SerializedField => ({ type: 'relation', single: true, required: false, unique: false, label, ...extra })
const missing = (name: string, extra: Partial<MissingPlace> = {}): MissingPlace => ({ key: `/${name}`, where: name, pointer: `/${name}`, hiddenBy: [], kind: 'entry', blocking: true, ...extra })

async function opened(values: Record<string, unknown>, { places = [], limits = [], errors = {}, required = false }: { places?: MissingPlace[], limits?: LimitPlace[], errors?: Record<string, string>, required?: boolean } = {}) {
  const fields = { contact: field('Contact', { required }), photo: field('Photo', { type: 'media' }) }
  const state = reactive({ values, errors: { ...errors }, places, limits })
  const generation = ref(0)
  const steps: string[] = []
  const setField = (name: string, value: unknown) => {
    state.values[name] = value
    state.errors[name] = ''
    state.places = state.places.filter(({ key }) => key !== `/${name}` || value !== null)
    state.limits = value === null ? [] : limits
  }
  const context = boundaryCast<EditorFormContext>({ fields: ref(fields), values: state.values, errors: state.errors, baselineGeneration: computed(() => generation.value), setField, ownStep: (write: () => void) => { steps.push('step'); write() } }, 'host')
  const wrapper = await mountSuspended(EditorUnshownFields, { props: { names: ['contact', 'photo'], places: state.places, limits: state.limits }, global: { provide: { [editorFormContextKey]: context } } })
  const press = async () => {
    await wrapper.get('button').trigger('click')
    await wrapper.setProps({ places: state.places, limits: state.limits })
  }
  return { wrapper, state, press, steps, saved: async () => { generation.value += 1; await nextTick() } }
}

describe('EditorUnshownFields', () => {
  afterEach(() => {
    admin.value = false
  })

  it('says nothing while no such field holds anything refused', async () => {
    const { wrapper } = await opened({ contact: 'open' })
    expect(wrapper.text()).toBe('')
  })

  it('names the field that stops the save with its cause, empties it as one step and gives it back', async () => {
    const { wrapper, state, press, steps, saved } = await opened({ contact: 'closed' }, { places: [missing('contact')] })
    expect(wrapper.get('.editor__unshown-lead').text()).toBe(en['editor.unshown.refused_one'])
    expect(wrapper.get('[data-field-key="contact"]').text()).toContain(`Contact: ${en['field.relation.missing']}`)
    expect(wrapper.get('.fix-line').text()).toContain(en['editor.unshown.fix'])

    const button = wrapper.get('button').element
    await press()
    expect(state.values.contact).toBeNull()
    expect(steps).toHaveLength(1)
    expect(wrapper.get('[data-field-key="contact"]').text()).toContain(en['editor.unshown.emptied'])
    expect(wrapper.find('.fix-line').exists()).toBe(false)
    expect(wrapper.get('button').element).toBe(button)
    expect(wrapper.get('button').text()).toBe(interpolate(en['editor.unshown.restore'], { field: 'Contact' }))

    await press()
    expect(state.values.contact).toBe('closed')
    expect(wrapper.get('[data-field-key="contact"]').text()).toContain(en['field.relation.missing'])

    await press()
    await saved()
    expect(wrapper.text()).toBe('')
  })

  it('names what a refused save said of the field, without the way out the form does not offer', async () => {
    const { t } = useT()
    const text = mediaTypeFieldText(t, ['image/*'], 'application/pdf')
    const cause = mediaTypeText(t, ['image/*'], 'application/pdf', 'field.media.typeNotAccepted')
    const { wrapper, press } = await opened({ photo: 'plan' }, { errors: { photo: text } })
    const row = wrapper.get('[data-field-key="photo"]')
    expect(row.text()).toContain('Photo: ')
    expect(text).toContain(en['field.media.typeNotAccepted.fix'])
    expect(row.text()).not.toContain(en['field.media.typeNotAccepted.fix'])
    await press()
    await press()
    expect(row.text()).toBe(`Photo: ${cause}${interpolate(en['editor.unshown.empty'], { field: 'Photo' })}`)
  })

  it('names a file whose type the field does not take before any save, and empties it', async () => {
    const { t } = useT()
    const message = mediaTypeFieldText(t, ['image/*'], 'application/pdf')
    const cause = mediaTypeText(t, ['image/*'], 'application/pdf', 'field.media.typeNotAccepted')
    const wrong: LimitPlace = { key: '/photo/type', where: 'Photo', message, field: 'photo', fieldLabel: 'Photo', place: '/photo', pointer: '/photo', hiddenBy: [], kind: 'type', blocking: true }
    const { wrapper, state, press } = await opened({ photo: 'plan' }, { limits: [wrong] })
    expect(wrapper.get('.editor__unshown-lead').text()).toBe(en['editor.unshown.refused_one'])
    expect(wrapper.get('.editor__unshown-text').text()).toBe(`Photo: ${cause}`)
    await press()
    expect(state.values.photo).toBeNull()
    expect(wrapper.get('.editor__unshown-text').text()).toBe(`Photo: ${en['editor.unshown.emptied']}`)
  })

  it('does not say that a save is refused which leaves the field as it is stored', async () => {
    const { wrapper } = await opened({ contact: 'closed', photo: 'gone' }, { places: [missing('contact', { blocking: false }), missing('photo', { blocking: false, kind: 'file' })] })
    expect(wrapper.get('.editor__unshown-lead').text()).toBe(en['editor.unshown.lead_other'])
    expect(wrapper.get('[data-field-key="photo"]').text()).toContain(en['field.media.missing'])
  })

  it('offers no emptying of a required field and says who can help', async () => {
    const places = [missing('contact')]
    const editor = await opened({ contact: 'closed' }, { places, required: true })
    expect(editor.wrapper.find('button').exists()).toBe(false)
    expect(editor.wrapper.get('.fix-line').text()).toContain(en['editor.unshown.fix.required'])
    admin.value = true
    const manager = await opened({ contact: 'closed' }, { places, required: true })
    expect(manager.wrapper.get('.fix-line').text()).toContain('editorOwned')
  })
})
