import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { getQuery, readBody } from 'h3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema, Document } from '#kestrel-admin/types/api'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { interpolate } from '#kestrel-admin/composables/useT'
import { en } from '#kestrel-admin/i18n/en'
import { useToast } from '#kestrel-admin/composables/useToast'
import { CLIPBOARD_STORAGE_KEY, serializeClipboardPayload } from '../utils/block-clipboard'
import CollectionEditor from './CollectionEditor.vue'

const { schema } = vi.hoisted(() => {
  const titleField: SerializedField = { type: 'text', required: true, unique: false, localized: true, label: 'Title' }
  const bodyField: SerializedField = { type: 'json', required: false, unique: false, localized: true, label: 'Body' }
  const single = (name: string, options: { hideable: boolean; set: boolean }): AdminSchema['collections'][number] => ({
    name,
    mode: 'single',
    translatable: true,
    routed: false,
    published: false,
    hasSlug: false,
    seo: false,
    status: false,
    layoutField: false,
    blocks: { enabled: true, ...(options.hideable ? { hideable: true } : {}) },
    editor: 'blocks',
    nav: true,
    placement: 'rail',
    fields: { title: titleField, body: bodyField },
    fieldLayout: [{ kind: 'row', fields: ['title'], tracks: [1] }],
    editorOwned: ['body'],
    capabilities: {
      get: { method: 'GET', path: `/${name}` },
      getAny: { method: 'GET', path: `/admin/${name}` },
      ...(options.set ? { set: { method: 'PUT', path: `/${name}` } } : {}),
    },
  })
  const pages: AdminSchema['collections'][number] = {
    ...single('hidePages', { hideable: true, set: false }),
    mode: 'multi',
    capabilities: {
      readAny: { method: 'GET', path: '/admin/hidePages/:id' },
      update: { method: 'PATCH', path: '/hidePages/:id' },
      translationState: { method: 'GET', path: '/admin/state/hidePages/:id' },
    },
  }
  const schema: AdminSchema = {
    locales: { all: ['de', 'en'], primary: 'de', prefixPrimary: false },
    collections: [
      single('hideHome', { hideable: true, set: true }),
      single('fixedHome', { hideable: false, set: true }),
      single('readHome', { hideable: true, set: false }),
      pages,
    ],
    features: [],
    capabilities: {},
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

const unregisterAll: (() => void)[] = []
afterEach(() => {
  unregisterAll.splice(0).forEach((unregister) => unregister())
  window.localStorage.removeItem(CLIPBOARD_STORAGE_KEY)
})

const HIDE_TOGGLE = `.editor3__fields button[aria-label="${en['blocks.inspectorHide']}"]`
const welcome = { id: 'b1', type: 'hero', props: { heading: 'Willkommen' } }

function stored(body: unknown[] = [welcome]): Document {
  return { id: 'single', title: 'Start', body, createdAt: 0, updatedAt: 0, _translations: { de: true } }
}

async function openRowMenu(
  wrapper: { get(selector: string): { trigger(event: string): Promise<void> } },
  n: number,
): Promise<HTMLElement[]> {
  await wrapper
    .get(`.block-tree__actions button[aria-label^="${interpolate(en['blocks.more'], { n, name: '' })}"]`)
    .trigger('click')
  await vi.waitFor(() => expect(document.querySelector('.ui-menu')).not.toBeNull())
  return [...document.querySelectorAll<HTMLElement>('.ui-menu__item')]
}

async function mountSingle(collection: string, body: unknown[] = [welcome]) {
  const saved: Record<string, unknown>[] = []
  unregisterAll.push(
    registerEndpoint(`/api/admin/${collection}`, { method: 'GET', handler: () => stored(body) }),
    registerEndpoint(`/api/${collection}`, {
      method: 'PUT',
      handler: async (event) => {
        const body = boundaryCast<Record<string, unknown>>(await readBody(event), 'json')
        saved.push(body)
        return { ...stored(), ...saved.at(-1) }
      },
    }),
  )
  const wrapper = await mountSuspended(CollectionEditor, {
    props: { collection, id: 'single', actions: false },
    attachTo: document.body,
  })
  await vi.waitFor(() => expect(wrapper.find('[data-block-id="b1"] .block-tree__node-label').exists()).toBe(true))
  await wrapper.get('[data-block-id="b1"] .block-tree__node-label').trigger('click')
  return { wrapper, saved }
}

describe('hiding a block in the editor', () => {
  it('hides the selected block with the toggle, marks it in the tree, announces it and saves the flag', async () => {
    const { wrapper, saved } = await mountSingle('hideHome')
    const toggle = wrapper.get(HIDE_TOGGLE)
    expect(toggle.attributes('aria-pressed')).toBe('false')

    await toggle.trigger('click')

    expect(wrapper.get(HIDE_TOGGLE).attributes('aria-pressed')).toBe('true')
    expect(wrapper.get('.editor3__fields .block-fields__hidden').text()).toBe(en['blocks.hiddenMarker'])
    expect(wrapper.get('[data-block-id="b1"] .block-tree__hidden-icon').attributes('aria-label')).toBe(
      en['blocks.hiddenMarker'],
    )
    expect(wrapper.get('.editor3__live').text()).toBe(
      interpolate(en['blocks.hiddenAnnounce'], { name: 'Hero – Willkommen' }),
    )

    await wrapper.get('form').trigger('submit')
    await vi.waitFor(() => expect(saved).toHaveLength(1))
    expect(saved[0]?.body).toEqual([{ id: 'b1', type: 'hero', props: { heading: 'Willkommen' }, hidden: true }])
    wrapper.unmount()
  })

  it('shows the block again, announces it and drops the key', async () => {
    const { wrapper } = await mountSingle('hideHome')
    await wrapper.get(HIDE_TOGGLE).trigger('click')
    await wrapper.get(HIDE_TOGGLE).trigger('click')

    expect(wrapper.get('.editor3__live').text()).toBe(
      interpolate(en['blocks.shownAnnounce'], { name: 'Hero – Willkommen' }),
    )
    expect(wrapper.find('[data-block-id="b1"] .block-tree__hidden-icon').exists()).toBe(false)
    wrapper.unmount()
  })

  it('offers no toggle where the collection cannot hide blocks', async () => {
    const { wrapper } = await mountSingle('fixedHome')
    expect(wrapper.find(HIDE_TOGGLE).exists()).toBe(false)
    wrapper.unmount()
  })

  it('shows the visibility as read-only text, without a toggle, to a role that cannot change the content', async () => {
    const readOnlyValues = (w: Awaited<ReturnType<typeof mountSingle>>['wrapper']) =>
      w
        .findAll('.editor3__fields input[readonly]')
        .map((input) => (input.element instanceof HTMLInputElement ? input.element.value : ''))
    const { wrapper } = await mountSingle('readHome')
    expect(wrapper.find(HIDE_TOGGLE).exists()).toBe(false)
    expect(readOnlyValues(wrapper)).toContain(en['switch.on'])
    expect(wrapper.find('.editor3__tree .block-tree__actions').exists()).toBe(false)
    wrapper.unmount()

    const { wrapper: hidden } = await mountSingle('readHome', [{ ...welcome, hidden: true }])
    expect(readOnlyValues(hidden)).toContain(en['switch.off'])
    hidden.unmount()
  })
})

describe('a hidden block where the collection cannot hide blocks', () => {
  it('keeps a stored hidden block marked and lets the toggle show it, with a note that it cannot be hidden again', async () => {
    const { wrapper, saved } = await mountSingle('fixedHome', [{ ...welcome, hidden: true }])
    expect(wrapper.find('[data-block-id="b1"] .block-tree__hidden-icon').exists()).toBe(true)
    const toggle = wrapper.get(HIDE_TOGGLE)
    expect(toggle.attributes('aria-pressed')).toBe('true')
    expect(wrapper.get(`[id="${toggle.attributes('aria-describedby')}"]`).text()).toBe(en['blocks.showOnlyNote'])

    await toggle.trigger('click')

    expect(wrapper.find('[data-block-id="b1"] .block-tree__hidden-icon').exists()).toBe(false)
    expect(wrapper.find(HIDE_TOGGLE).exists()).toBe(false)
    expect(wrapper.get('.editor3__live').text()).toBe(
      interpolate(en['blocks.shownAnnounce'], { name: 'Hero – Willkommen' }),
    )
    await wrapper.get('form').trigger('submit')
    await vi.waitFor(() => expect(saved).toHaveLength(1))
    expect(saved[0]?.body).toEqual([welcome])
    wrapper.unmount()
  })

  it('offers Show for the hidden block in the row menu, and no Hide once it is visible', async () => {
    const { wrapper } = await mountSingle('fixedHome', [{ ...welcome, hidden: true }])
    const items = await openRowMenu(wrapper, 1)
    expect(items.map((item) => item.textContent)).not.toContain(en['blocks.menuHide'])
    items.find((item) => item.textContent === en['blocks.menuShow'])!.click()
    await vi.waitFor(() => expect(wrapper.find('[data-block-id="b1"] .block-tree__hidden-icon').exists()).toBe(false))
    await vi.waitFor(() => expect(document.querySelector('.ui-menu')).toBeNull())

    const after = (await openRowMenu(wrapper, 1)).map((item) => item.textContent)
    expect(after).not.toContain(en['blocks.menuHide'])
    expect(after).not.toContain(en['blocks.menuShow'])
    wrapper.unmount()
  })

  it('pastes a hidden block as hidden, says it can be shown, and Show works on it', async () => {
    window.localStorage.setItem(
      CLIPBOARD_STORAGE_KEY,
      serializeClipboardPayload([{ id: 'x1', type: 'hero', props: { heading: 'Aktion' }, hidden: true }]),
    )
    const toast = useToast()
    const earlier = new Set(toast.items.map((item) => item.id))
    const { wrapper } = await mountSingle('fixedHome')

    ;(await openRowMenu(wrapper, 1)).find((item) => item.textContent === en['blocks.menuPaste'])!.click()

    await vi.waitFor(() => expect(wrapper.findAll('.editor3__tree [data-block-id]')).toHaveLength(2))
    const pastedId = wrapper.findAll('.editor3__tree [data-block-id]')[1]!.attributes('data-block-id')
    expect(pastedId).not.toBe('x1')
    expect(wrapper.find(`[data-block-id="${pastedId}"] .block-tree__hidden-icon`).exists()).toBe(true)
    await vi.waitFor(() =>
      expect(toast.items.filter((item) => !earlier.has(item.id))).toMatchObject([
        { type: 'info', message: `${interpolate(en['blocks.pasted'], { n: 1 })}. ${en['blocks.hiddenPastedOff']}` },
      ]),
    )
    await vi.waitFor(() => expect(document.querySelector('.ui-menu')).toBeNull())

    ;(await openRowMenu(wrapper, 2)).find((item) => item.textContent === en['blocks.menuShow'])!.click()
    await vi.waitFor(() =>
      expect(wrapper.find(`[data-block-id="${pastedId}"] .block-tree__hidden-icon`).exists()).toBe(false),
    )
    wrapper.unmount()
  })
})

describe('copying a language with hidden blocks', () => {
  it('keeps hidden blocks, nested ones included, when the content of another language is copied and saved', async () => {
    const source = [
      { id: 'h1', type: 'hero', props: { heading: 'Willkommen' }, hidden: true },
      {
        id: 'c1',
        type: 'columns',
        props: {},
        slots: { left: [{ id: 'c1a', type: 'hero', props: { heading: 'Links' }, hidden: true }], right: [] },
      },
    ]
    let saved: Record<string, unknown> | null = null
    unregisterAll.push(
      registerEndpoint('/api/admin/hidePages/p1', {
        method: 'GET',
        handler: (event) =>
          getQuery(event).locale === 'de'
            ? {
                id: 'p1',
                title: 'Start',
                body: source,
                createdAt: 0,
                updatedAt: 0,
                _translations: { de: true, en: false },
              }
            : { id: 'p1', createdAt: 0, updatedAt: 0, _translations: { de: true, en: false } },
      }),
      registerEndpoint('/api/admin/state/hidePages/p1', {
        method: 'GET',
        handler: () => ({
          id: 'p1',
          source: 'de',
          sourceChangedAt: null,
          locales: { en: { translated: false, stored: false, changedAt: null, basedOn: null, stale: false } },
        }),
      }),
      registerEndpoint('/api/hidePages/p1', {
        method: 'PATCH',
        handler: async (event) => {
          saved = boundaryCast<Record<string, unknown>>(await readBody(event), 'json')
          return { id: 'p1', createdAt: 0, updatedAt: 1, ...saved, _translations: { de: true, en: true } }
        },
      }),
    )
    const wrapper = await mountSuspended(CollectionEditor, {
      props: { collection: 'hidePages', id: 'p1', localeParam: 'en', actions: false },
      attachTo: document.body,
    })
    await vi.waitFor(() => expect(wrapper.find('.translation-copy-banner button').exists()).toBe(true))

    await wrapper.get('.translation-copy-banner button').trigger('click')
    await vi.waitFor(() => expect(wrapper.find('[data-block-id="c1a"] .block-tree__node-label').exists()).toBe(true))
    expect(wrapper.find('[data-block-id="h1"] .block-tree__hidden-icon').exists()).toBe(true)

    await wrapper.get('form').trigger('submit')
    await vi.waitFor(() => expect(saved).not.toBeNull())
    expect(saved).toMatchObject({ locale: 'en', body: source })
    wrapper.unmount()
  })
})
