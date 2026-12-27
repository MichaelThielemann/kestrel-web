import { computed, reactive } from 'vue'
import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { createError } from 'h3'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema, PageTreeNode } from '#kestrel-admin/types/api'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import { useSchema } from '../../composables/useSchema'
import type { FieldOption } from '../../utils/field-component'
import { editorFormContextKey } from '../../utils/editor-form-context'
import type { EditorFormContext } from '../../utils/editor-form-context'
import { en } from '#kestrel-admin/i18n/en'
import { de } from '#kestrel-admin/i18n/de'
import { useAdminLang } from '../../composables/useAdminLang'
import UiCombobox from '../ui/Combobox.vue'
import FieldRelation from './Relation.vue'
import { interpolate } from '#kestrel-admin/composables/useT'
import { viewOnlyKey } from '../../composables/useViewOnly'

const field = boundaryCast<FieldDef>(
  { type: 'relation', label: 'Parent page', relation: { collection: 'pages' } },
  'json',
)

const schema: AdminSchema = {
  locales: { all: ['de'], primary: 'de', prefixPrimary: false },
  collections: [
    {
      name: 'pages',
      mode: 'multi',
      translatable: true,
      routed: true,
      published: true,
      hasSlug: true,
      seo: false,
      status: false,
      layoutField: false,
      blocks: { enabled: false },
      editor: 'fields',
      nav: true,
      placement: 'rail',
      fields: {},
      capabilities: {
        listAll: { method: 'GET', path: '/admin/pages' },
        tree: { method: 'GET', path: '/admin/pages/tree' },
      },
    },
  ],
  features: [],
  capabilities: {},
}

const tree: PageTreeNode[] = [
  { id: 'about', parent: null, missingAbove: null, label: 'About us', paths: {}, live: {} },
  { id: 'team', parent: 'about', missingAbove: null, label: 'Team', paths: {}, live: {} },
  { id: 'jobs', parent: 'team', missingAbove: null, label: 'Jobs', paths: {}, live: {} },
  { id: 'contact', parent: null, missingAbove: null, label: 'Contact', paths: {}, live: {} },
]

function editing(id: string): EditorFormContext {
  return boundaryCast<EditorFormContext>(
    {
      values: {},
      pageFieldsBindings: computed(() => ({
        collection: 'pages',
        id,
        mode: 'multi',
        locale: 'de',
        fields: {},
        values: {},
        errors: {},
      })),
    },
    'host',
  )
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
    unregisterAll.push(
      registerEndpoint('/api/admin/pages', {
        method: 'GET',
        handler: () => ({
          items: tree.map((node) => ({ id: node.id, title: node.label, createdAt: 0, updatedAt: 0 })),
          total: tree.length,
        }),
      }),
    )
    await useSchema().load()
    return mountSuspended(FieldRelation, {
      props: { field, name: 'parent', locale: 'de', modelValue: null },
      global: { provide: { [editorFormContextKey]: editing(id) } },
    })
  }

  it('offers neither the page itself nor any page below it', async () => {
    const wrapper = await pickerFor('about')
    const offered = () =>
      boundaryCast<{ value: string }[]>(wrapper.getComponent(UiCombobox).props('options'), 'host').map((o) => o.value)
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
    unregisterAll.push(
      registerEndpoint('/api/admin/pages', {
        method: 'GET',
        handler: () => ({
          items: tree.map((node) => ({ id: node.id, title: node.label, createdAt: 0, updatedAt: 0 })),
          total: tree.length,
        }),
      }),
    )
    await useSchema().load()
    const form = boundaryCast<EditorFormContext>({ ...editing('new'), errorReasons: reactive(reasons) }, 'host')
    return mountSuspended(FieldRelation, {
      props: { field, name: 'Parent page', fieldKey: 'parent', locale: 'de', modelValue: 'contact', error },
      global: { provide: { [editorFormContextKey]: form } },
    })
  }

  const selectedOf = (wrapper: Awaited<ReturnType<typeof mounted>>) =>
    boundaryCast<{ label: string; placeholder?: boolean }[]>(wrapper.getComponent(UiCombobox).props('selected'), 'host')

  it('shows the picked page as not found, keeping the value, once the field carries the reason that the page does not exist', async () => {
    const wrapper = await mounted('any wording', { parent: 'parentMissing' })
    const combobox = wrapper.getComponent(UiCombobox)
    await vi.waitFor(() =>
      expect(selectedOf(wrapper)).toEqual([
        { value: 'contact', label: en['combobox.not_found'], placeholder: true, missing: true },
      ]),
    )
    expect(boundaryCast<{ value: string }[]>(combobox.props('options'), 'host').map((o) => o.value)).not.toContain(
      'contact',
    )
    expect(combobox.props('modelValue')).toBe('contact')
    wrapper.unmount()
  })

  it('keeps that marking when the admin language changes', async () => {
    const lang = useAdminLang()
    lang.value = 'de'
    const wrapper = await mounted(de['field.slug.reason.parentMissing'], { parent: 'parentMissing' })
    await vi.waitFor(() => expect(selectedOf(wrapper)[0]?.label).toBe(de['combobox.not_found']))
    lang.value = 'en'
    await vi.waitFor(() =>
      expect(selectedOf(wrapper)).toEqual([
        { value: 'contact', label: en['combobox.not_found'], placeholder: true, missing: true },
      ]),
    )
    wrapper.unmount()
  })

  it('shows the picked page by its title for any other error, whatever its wording', async () => {
    const wrapper = await mounted(en['field.slug.reason.parentMissing'], {})
    await vi.waitFor(() => expect(selectedOf(wrapper).map((o) => o.label)).toEqual(['Contact']))
    wrapper.unmount()
  })
})

describe('field/Relation that points at an entry that does not exist', () => {
  const unregisterAll: (() => void)[] = []
  const offices: AdminSchema = {
    ...schema,
    collections: [
      {
        ...schema.collections[0]!,
        name: 'offices',
        routed: false,
        published: false,
        hasSlug: false,
        capabilities: {
          listAll: { method: 'GET', path: '/admin/offices' },
          readAny: { method: 'GET', path: '/admin/offices/:id' },
        },
      },
    ],
  }

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useSchema().clear()
  })

  async function mounted(
    modelValue: string | string[],
    { many = false, readOnly = false, status = 404, gap = undefined as string | undefined } = {},
  ) {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => offices }))
    unregisterAll.push(
      registerEndpoint('/api/admin/offices', {
        method: 'GET',
        handler: () => ({ items: [{ id: 'open', title: 'Harbour', createdAt: 0, updatedAt: 0 }], total: 1 }),
      }),
    )
    for (const id of ['closed', 'moved'])
      unregisterAll.push(
        registerEndpoint(`/api/admin/offices/${id}`, {
          method: 'GET',
          handler: () => {
            throw createError({ statusCode: status })
          },
        }),
      )
    await useSchema().load()
    const office = boundaryCast<FieldDef>(
      { type: 'relation', label: 'Office', relation: { collection: 'offices', many } },
      'json',
    )
    return mountSuspended(FieldRelation, {
      props: { field: office, name: 'Office', locale: 'de', modelValue, gap },
      global: { provide: { [viewOnlyKey]: computed(() => readOnly) } },
    })
  }

  it('says so below the field with the way out, and shows the stand-in as a value, not as a placeholder', async () => {
    const wrapper = await mounted('closed')
    await vi.waitFor(() => expect(wrapper.find('.ui-field__warning').exists()).toBe(true))
    expect(wrapper.get('.ui-field__warning').text()).toBe(
      `${en['field.relation.missing']}${en['fix.label']}: ${en['editor.missing.fix.entry']}`,
    )
    expect(wrapper.get('.ui-combobox__trigger').text()).toContain(en['combobox.not_found'])
    expect(wrapper.find('.ui-combobox__value--placeholder').exists()).toBe(false)
    wrapper.unmount()
  })

  it('counts them where the field takes several', async () => {
    const wrapper = await mounted(['open', 'closed', 'moved'], { many: true })
    await vi.waitFor(() => expect(wrapper.find('.ui-field__warning').exists()).toBe(true))
    expect(wrapper.get('.ui-field__warning').text()).toBe(
      `${interpolate(en['field.relation.missingInList_other'], { n: 2 })}${en['fix.label']}: ${en['field.relation.missingInList.fix_other']}`,
    )
    expect(wrapper.find('.ui-combobox__placeholder').exists()).toBe(false)
    wrapper.unmount()
  })

  it('says in the read-only view too that the list breaks a bound', async () => {
    const wrapper = await mounted(['open'], { many: true, readOnly: true, gap: 'One is chosen, two are needed.' })
    expect(wrapper.get('.ui-fieldset__warning').text()).toBe('One is chosen, two are needed.')
    wrapper.unmount()
  })

  it('says nothing where the entry could not be read for another reason, nor in a view that cannot be changed', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const failed = await mounted('closed', { status: 503 })
    await vi.waitFor(() => expect(failed.text()).toContain(en['combobox.not_loaded']))
    expect(failed.find('.ui-field__warning').exists()).toBe(false)
    failed.unmount()

    const read = await mounted('closed', { readOnly: true })
    await vi.waitFor(() => expect(read.get('input').element.value).toBe(en['combobox.not_found']))
    expect(read.find('.ui-field__warning').exists()).toBe(false)
    read.unmount()
  })
})

describe('field/Relation that takes several entries up to a maximum', () => {
  const branches = [
    { value: 'a', label: 'Berlin' },
    { value: 'b', label: 'Bonn' },
    { value: 'c', label: 'Bremen' },
  ]

  async function mounted(modelValue: string[], max: number, gap?: string) {
    const unregister = registerEndpoint('/api/admin/branches', {
      method: 'GET',
      handler: () => ({
        items: branches.map(({ value, label }) => ({ id: value, title: label, createdAt: 0, updatedAt: 0 })),
        total: branches.length,
      }),
    })
    onTestFinished(unregister)
    unregisterSchema.push(
      registerEndpoint('/api/admin/schema', {
        method: 'GET',
        handler: () => ({
          ...schema,
          collections: [
            {
              ...schema.collections[0]!,
              name: 'branches',
              capabilities: { listAll: { method: 'GET', path: '/admin/branches' } },
            },
          ],
        }),
      }),
    )
    await useSchema().load()
    const field = boundaryCast<FieldDef>(
      { type: 'relation', label: 'Offices', relation: { collection: 'branches', many: true }, options: { max } },
      'json',
    )
    const wrapper = await mountSuspended(FieldRelation, {
      props: { field, name: 'Offices', locale: 'de', modelValue, gap },
    })
    onTestFinished(() => {
      wrapper.unmount()
      useSchema().clear()
    })
    return wrapper
  }
  const unregisterSchema: (() => void)[] = []
  afterEach(() => {
    unregisterSchema.splice(0).forEach((unregister) => unregister())
  })

  it('offers only the chosen entries once it is full, and says why in the list, not at the field, which is in order', async () => {
    const wrapper = await mounted(['a', 'b'], 2)
    const box = wrapper.getComponent(UiCombobox)
    const options = () => boundaryCast<FieldOption[]>(box.props('options'), 'host')
    await vi.waitFor(() => expect(options()).toHaveLength(3))
    expect(options().map((option) => [option.value, option.disabled])).toEqual([
      ['a', false],
      ['b', false],
      ['c', true],
    ])
    const said = interpolate(en['field.relation.limit_reached_other'], { count: 2 })
    expect(box.props('limit')).toBe(said)
    expect(wrapper.find('.ui-field__warning').exists()).toBe(false)
    expect(box.props('warning')).toBe(false)
    expect(wrapper.get('.ui-field__counter').classes()).not.toContain('ui-field__counter--warning')
    await wrapper.setProps({ modelValue: ['a'] })
    expect(options().some((option) => option.disabled)).toBe(false)
    expect(box.props('limit')).toBeUndefined()
  })

  it('says what the form says about too many entries, with the frame and the counter of a warning', async () => {
    const wrapper = await mounted(['a', 'b', 'c'], 1, 'Three are too many.')
    expect(wrapper.get('.ui-field__warning').text()).toBe('Three are too many.')
    expect(wrapper.getComponent(UiCombobox).props('warning')).toBe(true)
    expect(wrapper.get('.ui-field__counter').classes()).toContain('ui-field__counter--warning')
  })
})
