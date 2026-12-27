import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { setResponseStatus } from 'h3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed } from 'vue'
import { en } from '#kestrel-admin/i18n/en'
import { interpolate } from '#kestrel-admin/composables/useT'
import type { AdminSchema, Document } from '#kestrel-admin/types/api'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { answeredFailure } from '../actions/__fixtures__/error-answers'
import type { SaveFailure } from '../actions/types'
import CollectionEditor from './CollectionEditor.vue'

const { schema } = vi.hoisted(() => {
  const field = (type: string, label: string, fields?: Record<string, SerializedField>): SerializedField => ({
    type,
    label,
    required: false,
    unique: false,
    localized: false,
    ...(fields ? { options: { fields } } : {}),
  })
  const rows = { label: field('text', 'Label'), steps: field('repeater', 'Steps', { title: field('text', 'Title') }) }
  const imprint: AdminSchema['collections'][number] = {
    name: 'imprint',
    mode: 'single',
    translatable: false,
    routed: false,
    published: false,
    hasSlug: false,
    seo: false,
    status: false,
    layoutField: false,
    nav: true,
    placement: 'rail',
    blocks: { enabled: false },
    editor: 'fields',
    fields: {
      facts: field('repeater', 'Facts', rows),
      links: field('repeater', 'Links', rows),
      layout: field('text', 'Layout'),
      owner: { ...field('relation', 'Owner'), relation: { collection: 'imprint', many: false }, single: true },
      deputy: {
        ...field('relation', 'Deputy'),
        relation: { collection: 'imprint', many: false },
        single: true,
        condition: { field: 'layout', is: 'wide' },
      },
      photo: { ...field('media', 'Photo'), options: { accept: 'image' } },
      poster: { ...field('media', 'Poster'), options: { accept: 'image' }, condition: { field: 'layout', is: 'wide' } },
    },
    fieldLayout: [
      { kind: 'row', fields: ['layout', 'owner', 'deputy', 'photo', 'poster'], tracks: [1, 1, 1, 1, 1] },
      { kind: 'row', fields: ['facts'], tracks: [1] },
      { kind: 'row', fields: ['links'], tracks: [1] },
    ],
    editorOwned: [],
    capabilities: { get: { method: 'GET', path: '/imprint' }, set: { method: 'PUT', path: '/imprint' } },
  }
  const schema: AdminSchema = {
    locales: { all: ['de'], primary: 'de', prefixPrimary: false },
    collections: [imprint],
    features: [],
    capabilities: { listMedia: { method: 'GET', path: '/media' } },
  }
  return { schema }
})

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

beforeEach(() => {
  window.matchMedia = (media: string) => ({
    matches: false,
    media,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })
})

const undo: (() => void)[] = []
afterEach(() => {
  undo.splice(0).forEach((step) => step())
  document.body.innerHTML = ''
})

const rows = () => [
  { label: 'One', steps: [] },
  { label: 'Longer than allowed', steps: [] },
  { label: 'Three', steps: [{ title: 'Ok' }, { title: 'Longer than allowed' }] },
]

async function refusedSave(failure: SaveFailure, stored: Record<string, unknown> = {}) {
  undo.push(
    registerEndpoint('/api/imprint', {
      method: 'GET',
      handler: (): Document => ({
        id: 'single',
        facts: rows(),
        links: rows(),
        owner: 'gone',
        deputy: 'gone',
        ...stored,
        createdAt: 0,
        updatedAt: 1,
      }),
    }),
    registerEndpoint('/api/media', {
      method: 'GET',
      handler: () => ({ items: [{ id: 'f1', filename: 'plan.pdf', contentType: 'application/pdf' }], total: 1 }),
    }),
    registerEndpoint('/api/imprint', {
      method: 'PUT',
      handler: (event) => {
        setResponseStatus(event, failure.status)
        return {
          error: failure.message,
          code: failure.code,
          retryable: failure.retryable,
          step: failure.step,
          details: failure.details,
        }
      },
    }),
  )
  const wrapper = await mountSuspended(CollectionEditor, {
    props: { collection: 'imprint', id: 'single' },
    attachTo: document.body,
  })
  undo.push(() => wrapper.unmount())
  await vi.waitFor(() => expect(wrapper.find('.ui-repeater__row').exists()).toBe(true))
  await wrapper.get('[data-field-key="facts"] .ui-repeater__row input').setValue('Changed')
  await wrapper.get('form').trigger('submit')
  await vi.waitFor(() => expect(wrapper.find('.editor__error').exists()).toBe(true))
  const list = (name: string) => wrapper.get(`[data-field-key="${name}"]`)
  return {
    wrapper,
    marks: (name: string) => list(name).findAll('.ui-repeater__marker-text').length,
    focused: (name: string) => list(name).element.contains(document.activeElement),
  }
}

const tooLong = interpolate(en['validation.maxLength'], { max: 12 })
const answered = (...problems: { path: string; message: string }[]): SaveFailure => ({
  ...answeredFailure('singleRows'),
  details: { problems },
})
const lines = (wrapper: Awaited<ReturnType<typeof refusedSave>>['wrapper']) =>
  wrapper.findAll('.editor__error li').map((line) => line.text())

describe('a save refused for the rows of the second list of a form', () => {
  it('marks them there, names them in the notice and leads to them, a row within a row included', async () => {
    const { wrapper, marks, focused } = await refusedSave(answeredFailure('singleRows'))
    const places = wrapper.findAll('.editor__error a.ui-place-link')

    expect(wrapper.get('.editor__error .ui-message-lines__message').text()).toBe(
      `${en['editor.notSaved']} ${en['editor.invalidFields_other']}`,
    )
    expect(places.map((place) => place.text())).toEqual([
      'Links › Row 2 › Label',
      'Links › Row 3 › Steps › Row 2 › Title',
    ])
    expect(lines(wrapper)).toEqual(places.map((place) => `${place.text()}: ${tooLong}`))
    expect(marks('facts')).toBe(0)
    expect(marks('links')).toBeGreaterThan(0)
    for (const place of places) {
      await place.trigger('click')
      await vi.waitFor(() => expect(focused('links')).toBe(true))
      expect(document.activeElement).toMatchObject({ value: 'Longer than allowed' })
    }
  })

  it('marks no row and names the row the way ends at where the form lacks the field', async () => {
    const { wrapper, marks } = await refusedSave(
      answered({ path: '/1/colour', message: 'must NOT have more than 12 characters' }),
    )

    expect(wrapper.get('.editor__error .ui-message-lines__message').text()).toBe(
      `${en['editor.notSaved']} ${interpolate(en['editor.refusedPlace_one'], { n: 1 })}`,
    )
    expect(lines(wrapper)).toEqual([
      `${interpolate(en['editor.refusedPlace.beyond'], { place: 'Links › Row 2' })}: ${tooLong}`,
    ])
    expect(wrapper.get('.editor__error').text()).not.toContain('/links')
    expect(wrapper.get('.editor__error .fix-line').text()).toContain(en['reason.details.editor'])
    expect([marks('facts'), marks('links')]).toEqual([0, 0])
    expect(wrapper.find('.editor__error a.ui-place-link').exists()).toBe(false)
  })

  it('says at a list in a row and in the notice what is wrong with it beside what is wrong in its rows', async () => {
    const { wrapper } = await refusedSave(
      answered(
        { path: '/2/steps', message: 'must NOT have more than 1 items' },
        { path: '/2/steps/1/title', message: 'must NOT have more than 12 characters' },
      ),
    )
    const tooMany = interpolate(en['validation.maxEntries_one'], { count: 1 })

    expect(lines(wrapper)).toEqual([
      `Links › Row 3 › Steps: ${tooMany}`,
      `Links › Row 3 › Steps › Row 2 › Title: ${tooLong}`,
    ])
    expect(wrapper.findAll('.editor__error a.ui-place-link').map((place) => place.text())).toEqual([
      'Links › Row 3 › Steps',
      'Links › Row 3 › Steps › Row 2 › Title',
    ])
    const list = wrapper
      .get('[data-field-key="links"]')
      .findAll('.ui-repeater__row')
      .find((row) => row.text().includes(tooMany))
    expect(list?.text()).toContain(tooLong)

    await wrapper.get('.editor__error a.ui-place-link').trigger('click')
    await vi.waitFor(() => expect(document.activeElement?.textContent).toContain(en['field.repeater.add']))
    expect(document.activeElement?.closest('[data-field-key]')?.getAttribute('data-field-key')).toBe('steps')
  })
})

describe('a save refused for references to entries that are gone', () => {
  it('lists them once each with the cause the field gives, and leads to the field or to the one that hides it', async () => {
    const refs = ['owner', 'deputy'].map((name) => ({ field: name, to: 'imprint', id: 'gone' }))
    const { wrapper } = await refusedSave({
      status: 400,
      code: 'DANGLING_REF',
      retryable: false,
      message: 'imprint: owner references imprint/gone which does not exist',
      details: { refs },
    })
    const hidden = `Deputy ${interpolate(en['gaps.hiddenBy'], { fields: 'Layout' })}`

    expect(wrapper.get('.editor__error').classes()).toContain('ui-alert--warning')
    expect(wrapper.get('.editor__error .ui-message-lines__message').text()).toBe(
      `${en['editor.notSaved']} ${en['editor.invalidFields_other']}`,
    )
    expect(lines(wrapper)).toEqual([
      `Owner: ${en['field.relation.missing']}`,
      `${hidden}: ${en['field.relation.missing']}`,
    ])
    expect(wrapper.get('.editor__error .fix-line').text()).toContain(
      `${en['editor.missing.fix.entry']} ${interpolate(en['editor.places.fix.hidden'], { fields: '“Layout”' })}`,
    )
    expect(wrapper.get('[data-field-key="owner"]').text()).toContain(
      `${en['field.relation.missing']}${en['fix.label']}: ${en['editor.missing.fix.entry']}`,
    )

    const [owner, deputy] = wrapper.findAll('.editor__error a.ui-place-link')
    await owner?.trigger('click')
    await vi.waitFor(() =>
      expect(document.activeElement?.closest('[data-field-key]')?.getAttribute('data-field-key')).toBe('owner'),
    )
    await deputy?.trigger('click')
    await vi.waitFor(() =>
      expect(document.activeElement?.closest('[data-field-key]')?.getAttribute('data-field-key')).toBe('layout'),
    )
  })
})

describe('a save refused for files a field does not take', () => {
  const refusedFor = (...names: string[]): SaveFailure => ({
    status: 400,
    code: 'MEDIA_TYPE_NOT_ACCEPTED',
    retryable: false,
    message: 'imprint: wrong type',
    details: {
      refs: names.map((name) => ({
        field: name,
        path: [],
        to: 'media',
        id: 'f1',
        contentType: 'application/pdf',
        accept: ['image/*'],
      })),
    },
  })
  const held = { owner: null, deputy: null, photo: 'f1', poster: 'f1' }
  const broken = (wrapper: Awaited<ReturnType<typeof refusedSave>>['wrapper']) =>
    wrapper.findAll('.editor__limits-places a').map((link) => link.text())

  it('names each of them in one notice, the hidden one too', async () => {
    const hidden = `Poster ${interpolate(en['gaps.hiddenBy'], { fields: 'Layout' })}`
    const { wrapper } = await refusedSave(refusedFor('photo'), held)
    expect(lines(wrapper)).toHaveLength(1)
    await vi.waitFor(() => expect(broken(wrapper)).toEqual([hidden]))

    const both = await refusedSave(refusedFor('photo', 'poster'), held)
    await vi.waitFor(() => expect(both.wrapper.text()).toContain('plan.pdf'))
    expect(lines(both.wrapper).map((line) => line.split(':')[0])).toEqual(['Photo', hidden])
    expect(broken(both.wrapper)).toEqual([])
  })
})
