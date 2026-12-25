import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, reactive, ref } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema } from '#kestrel-admin/types/api'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import { editorFormContextKey, type EditorFormContext } from '../utils/editor-form-context'
import EditorMissingNotice from './EditorMissingNotice.vue'

const field = (type: string, extra: Partial<SerializedField> = {}): SerializedField => ({ type, required: false, unique: false, ...extra })
const panels = field('repeater', { label: 'Panels', options: { fields: {
  picture: field('media', { label: 'Picture' }),
  office: field('relation', { label: 'Office', relation: { collection: 'offices', many: false } }),
} } })

const { stored, routes, asked } = vi.hoisted(() => ({
  stored: { library: new Set<string>(), trash: new Set<string>(), offices: new Set<string>(), failing: false },
  routes: { names: ['listMedia', 'listMediaTrash'] },
  asked: [] as string[],
}))

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => boundaryCast<AdminSchema>({
    locales: { all: ['en'], primary: 'en', prefixPrimary: false },
    features: [],
    mediaTrash: true,
    capabilities: Object.fromEntries(routes.names.map((name) => [name, { method: 'GET', path: name === 'listMedia' ? '/admin/media' : '/admin/media/trash' }])),
    collections: [{ name: 'offices', mode: 'multi', fields: {}, capabilities: { readAny: { method: 'GET', path: '/admin/offices/:id' } } }],
  }, 'json')),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

mockNuxtImport('useAdminApi', () => () => (route: { path: string }, options?: { query?: { ids?: string } }) => {
  asked.push(route.path)
  if (stored.failing) return Promise.reject(new ApiError(500, 'INTERNAL', 'no answer', false))
  if (route.path === '/admin/media') {
    const items = (options?.query?.ids ?? '').split(',').filter((id) => stored.library.has(id)).map((id) => ({ id, filename: `${id}.png`, contentType: 'image/png' }))
    return Promise.resolve({ items, total: items.length })
  }
  if (route.path === '/admin/media/trash') return Promise.resolve({ items: [...stored.trash].map((id) => ({ id, filename: `${id}.png` })), total: stored.trash.size })
  const id = route.path.split('/').at(-1) ?? ''
  return stored.offices.has(id) ? Promise.resolve({ id }) : Promise.reject(new ApiError(404, 'NOT_FOUND', 'not found', false))
})

async function mounted(rows: Record<string, unknown>[]) {
  const values = reactive<Record<string, unknown>>({ panels: rows })
  const context = boundaryCast<EditorFormContext>({ fields: ref({ panels }), values }, 'host')
  const wrapper = await mountSuspended(EditorMissingNotice, { global: { provide: { [editorFormContextKey]: context } } })
  await flushPromises()
  return { wrapper, values }
}

describe('EditorMissingNotice', () => {
  beforeEach(() => {
    stored.library = new Set(['here'])
    stored.trash = new Set(['trashed'])
    stored.offices = new Set(['open'])
    stored.failing = false
    routes.names = ['listMedia', 'listMediaTrash']
    asked.length = 0
  })

  it('names each place whose file or entry does not exist, says what a save does and leads there', async () => {
    const { wrapper } = await mounted([{ picture: 'here', office: 'open' }, { picture: 'gone', office: 'closed' }])
    expect(wrapper.findAll('a.ui-place-link').map((link) => link.text())).toEqual(['Panels › Row 2 › Picture', 'Panels › Row 2 › Office'])
    expect(wrapper.get('.editor__limits-lead').text()).toBe(en['editor.missing.lead_other'].replace('{count}', '2'))
    expect(wrapper.get('.fix-line').text()).toContain(en['editor.missing.fix'])
    await wrapper.findAll('a.ui-place-link')[1]?.trigger('click')
    expect(wrapper.emitted('jump')).toMatchObject([[{ pointer: '/panels/1/office' }]])
    wrapper.unmount()
  })

  it('goes once the place holds another file, and says so', async () => {
    const { wrapper, values } = await mounted([{ picture: 'gone' }])
    expect(wrapper.get('.editor__limits-lead').text()).toBe(en['editor.missing.lead_one'].replace('{count}', '1'))
    values.panels = [{ picture: 'here' }]
    await flushPromises()
    expect(wrapper.find('.editor__limits-alert').exists()).toBe(false)
    expect(wrapper.text()).toBe(en['editor.missing.cleared'])
    wrapper.unmount()
  })

  it('says nothing about a file in the trash, nor where the lookup fails or the account may not list files or the trash', async () => {
    const trashed = await mounted([{ picture: 'trashed' }])
    expect(trashed.wrapper.text()).toBe('')
    trashed.wrapper.unmount()

    vi.spyOn(console, 'error').mockImplementation(() => {})
    stored.failing = true
    const failed = await mounted([{ picture: 'gone', office: 'closed' }])
    expect(failed.wrapper.text()).toBe('')
    failed.wrapper.unmount()

    stored.failing = false
    for (const names of [[], ['listMedia']]) {
      routes.names = names
      asked.length = 0
      const barred = await mounted([{ picture: 'trashed' }])
      expect(barred.wrapper.text()).toBe('')
      expect(asked).toEqual([])
      barred.wrapper.unmount()
    }
  })
})
