import { computed, reactive } from 'vue'
import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema, PageTreeNode } from '#kestrel-admin/types/api'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import { useSchema } from '../../composables/useSchema'
import { editorFormContextKey } from '../../utils/editor-form-context'
import type { EditorFormContext } from '../../utils/editor-form-context'
import { en } from '#kestrel-admin/i18n/en'
import { de } from '#kestrel-admin/i18n/de'
import { useAdminLang } from '../../composables/useAdminLang'
import UiCombobox from '../ui/Combobox.vue'
import FieldRelation from './Relation.vue'

const field = boundaryCast<FieldDef>({ type: 'relation', label: 'Parent page', relation: { collection: 'pages' } }, 'json')

const schema: AdminSchema = {
  locales: { all: ['de'], primary: 'de', prefixPrimary: false },
  collections: [{
    name: 'pages', mode: 'multi', translatable: true, routed: true, published: true, hasSlug: true, seo: false, status: false, layoutField: false,
    blocks: { enabled: false }, editor: 'fields', nav: true, placement: 'rail', fields: {},
    capabilities: { listAll: { method: 'GET', path: '/admin/pages' }, tree: { method: 'GET', path: '/admin/pages/tree' } },
  }],
  features: [],
  capabilities: {},
}

const tree: PageTreeNode[] = [
  { id: 'about', parent: null, label: 'About us', paths: {}, live: {} },
  { id: 'team', parent: 'about', label: 'Team', paths: {}, live: {} },
  { id: 'jobs', parent: 'team', label: 'Jobs', paths: {}, live: {} },
  { id: 'contact', parent: null, label: 'Contact', paths: {}, live: {} },
]

function editing(id: string): EditorFormContext {
  return boundaryCast<EditorFormContext>({ values: {}, pageFieldsBindings: computed(() => ({ collection: 'pages', id, mode: 'multi', locale: 'de', fields: {}, values: {}, errors: {} })) }, 'host')
}

describe('field/Relation as the parent picker', () => {
  const unregisterAll: (() => void)[] = []

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useSchema().clear()
  })

  async function pickerFor(id: string) {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/pages/tree', { method: 'GET', handler: () => tree }))
    unregisterAll.push(registerEndpoint('/api/admin/pages', { method: 'GET', handler: () => ({ items: tree.map((node) => ({ id: node.id, title: node.label, createdAt: 0, updatedAt: 0 })), total: tree.length }) }))
    await useSchema().load()
    return mountSuspended(FieldRelation, {
      props: { field, name: 'parent', locale: 'de', modelValue: null },
      global: { provide: { [editorFormContextKey]: editing(id) } },
    })
  }

  it('offers neither the page itself nor any page below it', async () => {
    const wrapper = await pickerFor('about')
    const offered = () => boundaryCast<{ value: string }[]>(wrapper.getComponent(UiCombobox).props('options'), 'host').map((o) => o.value)
    await vi.waitFor(() => expect(offered()).toEqual(['contact']))
    wrapper.unmount()
  })

  it('disables the picker and its frame while the form is disabled', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/pages/tree', { method: 'GET', handler: () => tree }))
    await useSchema().load()
    const wrapper = await mountSuspended(FieldRelation, {
      props: { field, name: 'parent', locale: 'de', modelValue: null, disabled: true },
      global: { provide: { [editorFormContextKey]: editing('about') } },
    })
    expect(wrapper.get('.ui-combobox__trigger').attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })

  it('offers every page for a new page', async () => {
    const wrapper = await pickerFor('new')
    await vi.waitFor(() => expect(wrapper.getComponent(UiCombobox).props('options')).toHaveLength(4))
    wrapper.unmount()
  })
})

describe('field/Relation as the parent field of a page whose parent is gone', () => {
  const unregisterAll: (() => void)[] = []

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useSchema().clear()
  })

  async function mounted(error: string, reasons: Record<string, string>) {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/pages/tree', { method: 'GET', handler: () => tree }))
    unregisterAll.push(registerEndpoint('/api/admin/pages', { method: 'GET', handler: () => ({ items: tree.map((node) => ({ id: node.id, title: node.label, createdAt: 0, updatedAt: 0 })), total: tree.length }) }))
    await useSchema().load()
    const form = boundaryCast<EditorFormContext>({ ...editing('new'), errorReasons: reactive(reasons) }, 'host')
    return mountSuspended(FieldRelation, {
      props: { field, name: 'Parent page', fieldKey: 'parent', locale: 'de', modelValue: 'contact', error },
      global: { provide: { [editorFormContextKey]: form } },
    })
  }

  const selectedOf = (wrapper: Awaited<ReturnType<typeof mounted>>) => boundaryCast<{ label: string, placeholder?: boolean }[]>(wrapper.getComponent(UiCombobox).props('selected'), 'host')

  it('shows the picked page as not found, keeping the value, once the field carries the reason that the page does not exist', async () => {
    const wrapper = await mounted('any wording', { parent: 'parentMissing' })
    const combobox = wrapper.getComponent(UiCombobox)
    await vi.waitFor(() => expect(selectedOf(wrapper)).toEqual([{ value: 'contact', label: en['combobox.not_found'], placeholder: true }]))
    expect(boundaryCast<{ value: string }[]>(combobox.props('options'), 'host').map((o) => o.value)).not.toContain('contact')
    expect(combobox.props('modelValue')).toBe('contact')
    wrapper.unmount()
  })

  it('keeps that marking when the admin language changes', async () => {
    const lang = useAdminLang()
    lang.value = 'de'
    const wrapper = await mounted(de['field.slug.reason.parentMissing'], { parent: 'parentMissing' })
    await vi.waitFor(() => expect(selectedOf(wrapper)[0]?.label).toBe(de['combobox.not_found']))
    lang.value = 'en'
    await vi.waitFor(() => expect(selectedOf(wrapper)).toEqual([{ value: 'contact', label: en['combobox.not_found'], placeholder: true }]))
    wrapper.unmount()
  })

  it('shows the picked page by its title for any other error, whatever its wording', async () => {
    const wrapper = await mounted(en['field.slug.reason.parentMissing'], {})
    await vi.waitFor(() => expect(selectedOf(wrapper).map((o) => o.label)).toEqual(['Contact']))
    wrapper.unmount()
  })
})
