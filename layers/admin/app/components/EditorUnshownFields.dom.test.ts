import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, nextTick, reactive, ref } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import { interpolate, useT } from '#kestrel-admin/composables/useT'
import type { LimitPlace } from '../composables/useEditFormValidation'
import type { MissingPlace } from '../composables/useMissingReferences'
import type { DocumentReference } from '../utils/document-references'
import type { RowErrorMap } from '../utils/row-errors'
import { editorFormContextKey, type EditorFormContext } from '../utils/editor-form-context'
import { goToPlace } from '../utils/go-to-place'
import { mediaTypeFieldText, mediaTypeText } from '../utils/media-type-text'
import EditorUnshownFields from './EditorUnshownFields.vue'

const admin = vi.hoisted(() => ({ value: false }))
vi.mock('../utils/reason-text', async (original) => ({ ...(await original<object>()), seesServerDetail: () => admin.value }))

const field = (label: string, extra: Partial<SerializedField> = {}): SerializedField => ({ type: 'relation', single: true, required: false, unique: false, label, ...extra })
const list = { type: 'media', single: undefined, options: { multiple: true } }
const panels = (extra: Partial<SerializedField> = {}) => field('Panels', { type: 'repeater', single: undefined, options: { fields: { heading: field('Heading', { type: 'text' }), icon: field('Icon', { type: 'media', single: undefined, ...extra }), office: field('Office', { single: undefined, relation: { collection: 'offices', many: true } }) } } })

type At = (string | number)[]
const held = (at: At, id: string, extra: Partial<DocumentReference> = {}): DocumentReference => ({ path: at, field: field(''), target: 'media', id, accept: null, pointer: `/${at.join('/')}`, carrier: String(at[0]), ...extra })
const missing = (name: string, extra: Partial<MissingPlace> = {}): MissingPlace => ({ key: `/${name}`, where: name[0]?.toUpperCase() + name.slice(1), pointer: `/${name}`, hiddenBy: [], kind: 'entry', blocking: true, references: [], ...extra })
const wrong = (at: At, ids: string[], message = 'Not an image.'): LimitPlace => ({ key: `/${at.join('/')}/type`, where: at.join(' '), message, field: String(at[0]), fieldLabel: '', place: `/${at.join('/')}`, pointer: `/${at.join('/')}`, hiddenBy: [], kind: 'type', blocking: true, references: ids.map((id) => held(at, id)) })

const holds = (values: Record<string, unknown>, { path, id }: DocumentReference) => JSON.stringify(values[String(path[0])] ?? null).includes(id)

interface Opened { fields?: Record<string, SerializedField>, places?: MissingPlace[], limits?: LimitPlace[], errors?: Record<string, string>, rowErrors?: Record<string, RowErrorMap> }

async function opened(values: Record<string, unknown>, { fields: more = {}, places = [], limits = [], errors = {}, rowErrors = {} }: Opened = {}) {
  const fields: Record<string, SerializedField> = { contact: field('Contact'), photo: field('Photo', { type: 'media' }), gallery: field('Gallery', list), panels: panels(), seo: field('SEO', { type: 'json', single: undefined }), ...more }
  const state = reactive({ values, errors: { ...errors } })
  const generation = ref(0)
  const steps: string[] = []
  const setField = (name: string, value: unknown) => {
    state.values[name] = value
    state.errors[name] = ''
  }
  const context = boundaryCast<EditorFormContext>({ fields: ref(fields), values: state.values, errors: state.errors, pageFieldsBindings: ref({ rowErrors }), baselineGeneration: computed(() => generation.value), setField, ownStep: (write: () => void) => { steps.push('step'); write() } }, 'host')
  const found = () => ({
    places: places.filter(({ key, references }) => (references.length > 0 ? references.some((reference) => holds(state.values, reference)) : state.values[key.slice(1)] !== null)),
    limits: limits.filter(({ references = [] }) => references.length === 0 || references.some((reference) => holds(state.values, reference))),
  })
  const wrapper = await mountSuspended(EditorUnshownFields, { props: { names: Object.keys(fields), ...found() }, attachTo: document.body, global: { provide: { [editorFormContextKey]: context } } })
  const press = async (text: string) => {
    await wrapper.findAll('button').find((button) => button.text() === text)?.trigger('click')
    await wrapper.setProps(found())
  }
  const texts = (selector: string) => wrapper.findAll(selector).map((found) => found.text())
  return { wrapper, state, press, steps, leads: () => texts('.editor__unshown-lead'), lines: () => texts('.editor__unshown-field'), pending: () => texts('.editor__unshown-pending'), buttons: () => texts('button'), fix: () => texts('.fix-line').join(), saved: async () => { generation.value += 1; await nextTick() } }
}

const EMPTY = (name: string) => interpolate(en['editor.unshown.empty'], { field: name })
const RESTORE = (name: string) => interpolate(en['editor.unshown.restore'], { field: name })

describe('EditorUnshownFields', () => {
  afterEach(() => {
    admin.value = false
    document.body.innerHTML = ''
  })

  it('says nothing while no such field holds anything refused', async () => {
    const { wrapper } = await opened({ contact: 'open' })
    expect(wrapper.text()).toBe('')
  })

  it('names the field that stops the save with its cause, empties its one value as one step and gives it back, with the focus on the way back', async () => {
    const { wrapper, state, press, steps, saved, leads, lines, pending, buttons, fix } = await opened({ contact: 'closed' }, { places: [missing('contact')] })
    expect(leads()).toEqual([interpolate(en['editor.unshown.refused_one'], { count: 1 })])
    expect(lines()).toEqual([`Contact: ${en['field.relation.missing']}`])
    expect(fix()).toContain(en['editor.unshown.fix'])

    await press(EMPTY('Contact'))
    expect(state.values.contact).toBeNull()
    expect(steps).toHaveLength(1)
    expect([leads(), lines(), fix()]).toEqual([[], [], ''])
    expect(pending()).toEqual([interpolate(en['editor.unshown.emptied'], { fields: 'Contact' })])
    expect(document.activeElement?.textContent.trim()).toBe(RESTORE('Contact'))

    await press(RESTORE('Contact'))
    expect(state.values.contact).toBe('closed')
    expect(lines()).toEqual([`Contact: ${en['field.relation.missing']}`])
    expect(document.activeElement?.textContent.trim()).toBe(EMPTY('Contact'))

    await press(buttons()[0] ?? '')
    await saved()
    expect(wrapper.text()).toBe('')
  })

  it('names what a refused save said of the field, without the way out the form does not offer, also after it was given back', async () => {
    const { t } = useT()
    const cause = mediaTypeText(t, ['image/*'], 'application/pdf', 'field.media.typeNotAccepted')
    const { press, lines } = await opened({ photo: 'plan' }, { errors: { photo: mediaTypeFieldText(t, ['image/*'], 'application/pdf') } })
    expect(lines()).toEqual([`Photo: ${cause}`])
    await press(EMPTY('Photo'))
    await press(RESTORE('Photo'))
    expect(lines()).toEqual([`Photo: ${cause}`])
  })

  it('counts what stops the save apart from what does not, and names both causes', async () => {
    const { leads, lines, buttons } = await opened({ contact: 'closed', gallery: ['gone', 'photo'] }, { places: [missing('contact'), missing('gallery', { blocking: false, kind: 'file', references: [held(['gallery'], 'gone')] })] })
    expect(leads()).toEqual([interpolate(en['editor.unshown.refused_one'], { count: 1 }), interpolate(en['editor.unshown.rest_one'], { count: 1 })])
    expect(lines()).toEqual([`Contact: ${en['field.relation.missing']}`, `Gallery: ${en['field.media.missing']}`])
    expect(buttons()).toEqual([EMPTY('Contact'), interpolate(en['editor.unshown.remove.file_one'], { field: 'Gallery' })])
  })

  it('does not say that a save is refused which leaves the field as it is stored', async () => {
    const { leads, buttons } = await opened({ contact: 'closed', photo: 'gone' }, { places: [missing('contact', { blocking: false }), missing('photo', { blocking: false, kind: 'file' })] })
    expect(leads()).toEqual([interpolate(en['editor.unshown.lead_other'], { count: 2 })])
    expect(buttons()).toHaveLength(2)
  })

  it('takes the wrong and the missing files out of a list, each by a button of its own, keeps the others and gives all of them back', async () => {
    const stored = ['plan', 'photo', 'gone', 'sheet', 'map']
    const { state, press, lines, pending, buttons } = await opened({ gallery: stored }, { limits: [wrong(['gallery'], ['plan', 'sheet'])], places: [missing('gallery', { blocking: false, kind: 'file', references: [held(['gallery'], 'gone')] })] })
    const files = interpolate(en['editor.unshown.remove.wrong_other'], { count: 2, field: 'Gallery' })
    const gone = interpolate(en['editor.unshown.remove.file_one'], { field: 'Gallery' })
    expect(buttons()).toEqual([files, gone])

    await press(files)
    expect(state.values.gallery).toEqual(['photo', 'gone', 'map'])
    expect(lines()).toEqual([`Gallery: ${en['field.media.missing']}`])
    expect(pending()).toEqual([interpolate(en['editor.unshown.removed'], { parts: interpolate(en['editor.unshown.part.wrong_other'], { count: 2, field: 'Gallery' }) })])
    expect(buttons()).toEqual([gone, RESTORE('Gallery')])
    expect(document.activeElement?.textContent.trim()).toBe(RESTORE('Gallery'))

    await press(gone)
    expect(state.values.gallery).toEqual(['photo', 'map'])
    await press(RESTORE('Gallery'))
    expect(state.values.gallery).toEqual(stored)
    expect(buttons()).toEqual([files, gone])
  })

  it('takes out of rows only what is wrong in them, at every depth, and keeps the rows', async () => {
    const rows = [{ heading: 'Low tide', icon: 'plan', office: ['closed', 'open'] }, { heading: 'High tide', icon: 'photo' }]
    const { state, press, buttons } = await opened({ panels: rows }, { limits: [wrong(['panels', 0, 'icon'], ['plan'])], places: [missing('panels', { key: '/panels/0/office', blocking: false, references: [held(['panels', 0, 'office'], 'closed', { target: 'offices' })] })] })
    expect(buttons()).toEqual([interpolate(en['editor.unshown.remove.wrong_one'], { field: 'Panels' }), interpolate(en['editor.unshown.remove.entry_one'], { field: 'Panels' })])
    await press(buttons()[0] ?? '')
    await press(buttons()[0] ?? '')
    expect(state.values.panels).toEqual([{ heading: 'Low tide', icon: null, office: ['open'] }, { heading: 'High tide', icon: 'photo' }])
  })

  it('names the rows a refused save named where nothing else is known of them, and offers nothing there', async () => {
    const { lines, buttons } = await opened({ panels: [{ icon: 'plan' }] }, { rowErrors: { panels: { 0: { fields: { icon: 'Not an image.' } } } } })
    expect(lines()).toEqual([`Panels › Row 1 › Icon: Not an image. ${en['editor.unshown.stuck']}`])
    expect(buttons()).toEqual([])
  })

  it('leaves a field alone whose required value would go, in the field, its list or its rows, and one that cannot lose a part', async () => {
    const required = { required: true }
    const fields = { contact: field('Contact', required), gallery: field('Gallery', { ...list, ...required }), panels: panels(required) }
    const only = await opened({ contact: 'closed', gallery: ['plan'], panels: [{ icon: 'plan' }] }, { fields, places: [missing('contact')], limits: [wrong(['gallery'], ['plan']), wrong(['panels', 0, 'icon'], ['plan'])] })
    expect(only.buttons()).toEqual([])
    expect(only.lines()).toEqual([`Contact: ${en['field.relation.missing']} ${en['editor.unshown.stuckRequired']}`, `gallery: Not an image. ${en['editor.unshown.stuckRequired']}`, `panels 0 icon: Not an image. ${en['editor.unshown.stuck']}`])
    expect(only.fix()).toContain(interpolate(en['editor.unshown.fix.stuck_other'], { fields: '“Contact”, “Gallery”, and “Panels”' }))
    expect(only.fix()).not.toContain(en['editor.unshown.fix'])

    const beside = await opened({ contact: 'closed', photo: 'gone' }, { fields, places: [missing('contact'), missing('photo', { kind: 'file' })] })
    expect(beside.fix()).toContain(`${interpolate(en['editor.unshown.fix.stuck_one'], { fields: '“Contact”' })} ${en['editor.unshown.fix.others']}`)

    const others = await opened({ gallery: ['plan', 'photo'] }, { fields, limits: [wrong(['gallery'], ['plan'])] })
    expect(others.buttons()).toEqual([interpolate(en['editor.unshown.remove.wrong_one'], { field: 'Gallery' })])

    const long = await opened({ gallery: ['a', 'b', 'c'] }, { limits: [{ ...wrong(['gallery'], [], 'Two files at most.'), kind: 'limit', references: undefined }] })
    expect(long.buttons()).toEqual([])
    expect(long.lines()).toEqual([`gallery: Two files at most. ${en['editor.unshown.stuck']}`])
  })

  it('leaves an error of a field alone that has an editor of its own', async () => {
    const { wrapper } = await opened({ seo: {} }, { errors: { seo: 'Too long.' } })
    expect(wrapper.text()).toBe('')
  })

  it('names the step that shows the field to an administrator, and a link leads to its line, never to a button', async () => {
    const places = [missing('contact')]
    admin.value = true
    const stuck = await opened({ contact: 'closed' }, { places, fields: { contact: field('Contact', { required: true }) } })
    expect(stuck.fix()).toContain('editorOwned')
    stuck.wrapper.unmount()

    const { wrapper } = await opened({ contact: 'closed' }, { places })
    await goToPlace(wrapper.get('.editor__limits').element, '/contact', { blocksField: '', values: {}, showBlock: () => {} })
    expect(document.activeElement?.textContent).toBe(`Contact: ${en['field.relation.missing']}`)
  })
})
