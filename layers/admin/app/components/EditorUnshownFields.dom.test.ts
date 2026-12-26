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
import { goToPlace } from '../utils/go-to-place'
import { mediaTypeFieldText, mediaTypeText } from '../utils/media-type-text'
import EditorUnshownFields from './EditorUnshownFields.vue'

const admin = vi.hoisted(() => ({ value: false }))
vi.mock('../utils/reason-text', async (original) => ({ ...(await original<object>()), seesServerDetail: () => admin.value }))

const field = (label: string, extra: Partial<SerializedField> = {}): SerializedField => ({ type: 'relation', single: true, required: false, unique: false, label, ...extra })
const missing = (name: string, extra: Partial<MissingPlace> = {}): MissingPlace => ({ key: `/${name}`, where: name[0]?.toUpperCase() + name.slice(1), pointer: `/${name}`, hiddenBy: [], kind: 'entry', blocking: true, ...extra })

async function opened(values: Record<string, unknown>, { places = [], limits = [], errors = {}, required = false }: { places?: MissingPlace[], limits?: LimitPlace[], errors?: Record<string, string>, required?: boolean } = {}) {
  const fields = { contact: field('Contact', { required }), photo: field('Photo', { type: 'media' }), gallery: field('Gallery', { type: 'media', single: undefined }), seo: field('SEO', { type: 'json', single: undefined }) }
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
  const wrapper = await mountSuspended(EditorUnshownFields, { props: { names: ['contact', 'photo', 'gallery', 'seo'], places: state.places, limits: state.limits }, global: { provide: { [editorFormContextKey]: context } } })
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
    expect(wrapper.get('.editor__unshown-field').text()).toContain(`Contact: ${en['field.relation.missing']}`)
    expect(wrapper.get('.fix-line').text()).toContain(en['editor.unshown.fix'])

    const button = wrapper.get('button').element
    await press()
    expect(state.values.contact).toBeNull()
    expect(steps).toHaveLength(1)
    expect(wrapper.get('.editor__unshown-field').text()).toContain(en['editor.unshown.emptied'])
    expect(wrapper.find('.fix-line').exists()).toBe(false)
    expect(wrapper.get('button').element).toBe(button)
    expect(wrapper.get('button').text()).toBe(interpolate(en['editor.unshown.restore'], { field: 'Contact' }))

    await press()
    expect(state.values.contact).toBe('closed')
    expect(wrapper.get('.editor__unshown-field').text()).toContain(en['field.relation.missing'])

    await press()
    await saved()
    expect(wrapper.text()).toBe('')
  })

  it('names what a refused save said of the field, without the way out the form does not offer', async () => {
    const { t } = useT()
    const text = mediaTypeFieldText(t, ['image/*'], 'application/pdf')
    const cause = mediaTypeText(t, ['image/*'], 'application/pdf', 'field.media.typeNotAccepted')
    const { wrapper, press } = await opened({ photo: 'plan' }, { errors: { photo: text } })
    const line = `Photo: ${cause}`
    expect(wrapper.get('.editor__unshown-field').text()).toBe(line)
    await press()
    await press()
    expect(wrapper.get('.editor__unshown-field').text()).toBe(line)
  })

  it('names a file whose type the field does not take before any save, and empties it', async () => {
    const { t } = useT()
    const message = mediaTypeFieldText(t, ['image/*'], 'application/pdf')
    const cause = mediaTypeText(t, ['image/*'], 'application/pdf', 'field.media.typeNotAccepted')
    const wrong: LimitPlace = { key: '/photo/type', where: 'Photo', message, field: 'photo', fieldLabel: 'Photo', place: '/photo', pointer: '/photo', hiddenBy: [], kind: 'type', blocking: true }
    const { wrapper, state, press } = await opened({ photo: 'plan' }, { limits: [wrong] })
    expect(wrapper.get('.editor__unshown-lead').text()).toBe(en['editor.unshown.refused_one'])
    expect(wrapper.get('.editor__unshown-field').text()).toBe(`Photo: ${cause}`)
    await press()
    expect(state.values.photo).toBeNull()
    expect(wrapper.get('.editor__unshown-field').text()).toBe(`Photo: ${en['editor.unshown.emptied']}`)
  })

  it('does not say that a save is refused which leaves the field as it is stored', async () => {
    const { wrapper } = await opened({ contact: 'closed', photo: 'gone' }, { places: [missing('contact', { blocking: false }), missing('photo', { blocking: false, kind: 'file' })] })
    expect(wrapper.get('.editor__unshown-lead').text()).toBe(en['editor.unshown.lead_other'])
    expect(wrapper.findAll('.editor__unshown-field').map((line) => line.text())).toEqual([`Contact: ${en['field.relation.missing']}`, `Photo: ${en['field.media.missing']}`])
    expect(wrapper.findAll('button')).toHaveLength(2)
  })

  it('empties a list as a whole where a file in it stops the save, naming each place', async () => {
    const wrong = (at: number): LimitPlace => ({ key: `/gallery/${at}/type`, where: 'Gallery', message: `Not an image ${at}.`, field: 'gallery', fieldLabel: 'Gallery', place: `/gallery/${at}`, pointer: `/gallery/${at}`, hiddenBy: [], kind: 'type', blocking: true })
    const { wrapper, state, press } = await opened({ gallery: ['plan', 'photo', 'plan'] }, { limits: [wrong(0), wrong(2)] })
    expect(wrapper.findAll('.editor__unshown-field').map((line) => line.text())).toEqual(['Gallery: Not an image 0.', 'Gallery: Not an image 2.'])
    expect(wrapper.findAll('button').map((button) => button.text())).toEqual([interpolate(en['editor.unshown.empty'], { field: 'Gallery' })])
    await press()
    expect(state.values.gallery).toBeNull()
    expect(wrapper.findAll('.editor__unshown-field').map((line) => line.text())).toEqual([`Gallery: ${en['editor.unshown.emptied']}`])
    await press()
    expect(state.values.gallery).toEqual(['plan', 'photo', 'plan'])
  })

  it('leaves a list alone that no save is refused for, and an error of a field with an editor of its own', async () => {
    const { wrapper } = await opened({ gallery: ['gone', 'photo'], seo: {} }, { places: [missing('gallery', { key: '/gallery', blocking: false, kind: 'file' })], errors: { seo: 'Too long.' } })
    expect(wrapper.findAll('.editor__unshown-field').map((line) => line.text())).toEqual([`Gallery: ${en['field.media.missing']}`])
    expect(wrapper.find('button').exists()).toBe(false)
    expect(wrapper.get('.fix-line').text()).toContain(interpolate(en['editor.unshown.fix.kept_one'], { fields: '“Gallery”' }))
  })

  it('offers no emptying of a required field, says who can help, and a link leads to its line', async () => {
    const places = [missing('contact')]
    const editor = await opened({ contact: 'closed' }, { places, required: true })
    expect(editor.wrapper.find('button').exists()).toBe(false)
    expect(editor.wrapper.get('.fix-line').text()).toContain(interpolate(en['editor.unshown.fix.kept_one'], { fields: '“Contact”' }))
    admin.value = true
    const manager = await opened({ contact: 'closed' }, { places, required: true })
    expect(manager.wrapper.get('.fix-line').text()).toContain('editorOwned')

    const notice = manager.wrapper.get('.editor__limits').element
    document.body.append(notice)
    await goToPlace(notice, '/contact', { blocksField: '', values: {}, showBlock: () => {} })
    expect(document.activeElement?.textContent).toBe(`Contact: ${en['field.relation.missing']}`)
    notice.remove()
  })
})
