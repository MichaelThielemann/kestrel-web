import { flushPromises } from '@vue/test-utils'
import type { VueWrapper } from '@vue/test-utils'
import { computed, defineComponent, h, reactive } from 'vue'
import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { getQuery, readBody } from 'h3'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema, Document } from '#kestrel-admin/types/api'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import { useToast } from '#kestrel-admin/composables/useToast'
import { useAuth, useSigningOut } from '#kestrel-admin/composables/useAuth'
import { useUnsavedGuard } from '#kestrel-admin/composables/useUnsavedGuard'
import { replyToQuestion } from '../../../utils/__fixtures__/answer-question'
import { keyboardFocus } from '../../../utils/__fixtures__/keyboard-focus'
import RecordPage from './[id].vue'

beforeEach(() => {
  window.matchMedia = (query: string): MediaQueryList => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })
})

function widgetsCapabilities(withDelete: boolean): AdminSchema['collections'][number]['capabilities'] {
  return {
    readAny: { method: 'GET', path: '/admin/widgets/:id' },
    update: { method: 'PATCH', path: '/widgets/:id' },
    ...(withDelete ? { delete: { method: 'DELETE', path: '/widgets/:id' } } : {}),
  }
}

const { rawSchemaState } = vi.hoisted(() => {
  const titleField: SerializedField = { type: 'text', required: true, unique: false, localized: true, label: 'Title' }
  function collection(
    capabilities: AdminSchema['collections'][number]['capabilities'],
  ): AdminSchema['collections'][number] {
    return {
      name: 'widgets',
      mode: 'multi',
      translatable: true,
      routed: false,
      published: false,
      hasSlug: false,
      seo: false,
      status: false,
      layoutField: false,
      blocks: { enabled: false },
      editor: 'fields',
      nav: true,
      placement: 'rail',
      fields: { title: titleField },
      fieldLayout: [{ kind: 'row', fields: ['title'], tracks: [1] }],
      capabilities,
    }
  }
  return {
    rawSchemaState: {
      collection: collection({
        readAny: { method: 'GET', path: '/admin/widgets/:id' },
        update: { method: 'PATCH', path: '/widgets/:id' },
      }),
      locales: ['en'] as string[],
    },
  }
})
const schemaState = reactive(rawSchemaState)

const { navigations, routeQuery } = vi.hoisted(() => {
  const query: { value: Record<string, string> } = { value: {} }
  return { navigations: { to: [] as string[], onNavigate: null as (() => void) | null }, routeQuery: query }
})

mockNuxtImport('navigateTo', () => (to: unknown) => {
  navigations.to.push(typeof to === 'string' ? to : JSON.stringify(to))
  navigations.onNavigate?.()
  return Promise.resolve(undefined)
})

mockNuxtImport('useRoute', () => () => ({
  params: { collection: 'widgets', id: 'w1' },
  query: routeQuery.value,
  path: '/admin/widgets/w1',
  fullPath: '/admin/widgets/w1',
}))

mockNuxtImport('useSchema', () => () => ({
  schema: computed<AdminSchema>(() => ({
    locales: { all: schemaState.locales, primary: 'en', prefixPrimary: false },
    collections: [schemaState.collection],
    features: [],
    capabilities: {},
  })),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

function baseRecord(): Document {
  return { id: 'w1', title: 'A widget', createdAt: 0, updatedAt: 0, _translations: { en: true } }
}

describe('the record page head', () => {
  const unregisterAll: (() => void)[] = []

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
  })

  it('keeps the shape of the loaded head while the record loads, with a neutral title, and says it is loading only once', async () => {
    let answer: (record: Document) => void = () => {}
    unregisterAll.push(
      registerEndpoint('/api/admin/widgets/w1', {
        method: 'GET',
        handler: () =>
          new Promise<Document>((resolve) => {
            answer = resolve
          }),
      }),
    )

    const wrapper = await mountSuspended(RecordPage)
    const loadingHead = wrapper.get('.record-title')
    expect(loadingHead.get('.record-title__back').attributes('href')).toBe('/admin/widgets')
    expect(loadingHead.get('h1').text()).not.toBe('')
    expect(loadingHead.get('h1').text()).not.toContain(en['editor.loading'])
    expect(wrapper.text().split(en['editor.loading']).length - 1).toBe(1)

    answer(baseRecord())
    await vi.waitFor(() => expect(wrapper.get('.record-title h1').text()).toBe('A widget'))
    expect(wrapper.get('.record-title__back').attributes('href')).toBe('/admin/widgets')
    wrapper.unmount()
  })

  it.each([
    ['is empty', '', true, en['list.emptyTitle']],
    ['is missing with the whole translation', null, false, en['list.missingTranslation']],
  ])(
    'names the language of the title it borrows while the title of the edited language %s, and drops the name once a title is typed',
    async (_state, title, translated, cause) => {
      schemaState.locales = ['en', 'de']
      routeQuery.value = { locale: 'de' }
      onTestFinished(() => {
        schemaState.locales = ['en']
        routeQuery.value = {}
      })
      const translations = { en: true, de: translated }
      const before = schemaState.collection
      schemaState.collection = {
        ...before,
        capabilities: {
          ...before.capabilities,
          translationState: { method: 'GET', path: '/admin/translations/of/widgets/:id' },
        },
      }
      onTestFinished(() => {
        schemaState.collection = before
      })
      const locales = { de: { translated, stored: translated, changedAt: null, basedOn: null, stale: false } }
      unregisterAll.push(
        registerEndpoint('/api/admin/translations/of/widgets/w1', {
          method: 'GET',
          handler: () => ({ id: 'w1', source: 'en', sourceChangedAt: null, locales }),
        }),
      )
      unregisterAll.push(
        registerEndpoint('/api/admin/widgets/w1', {
          method: 'GET',
          handler: (event) => ({
            ...baseRecord(),
            title: getQuery(event).locale === 'en' ? 'A widget' : title,
            _translations: translations,
          }),
        }),
      )

      const wrapper = await mountSuspended(RecordPage, { attachTo: document.body })
      await vi.waitFor(() => expect(wrapper.get('.record-title h1').text()).toBe('A widget'))
      const mark = wrapper.get('.record-title .title-locale')
      expect(mark.text()).toBe('EN')
      await keyboardFocus(mark)
      await vi.waitFor(() => expect(document.body.querySelector('.ui-tooltip')?.textContent).toContain(cause))
      expect(wrapper.get('.record-title__text').text()).toBe('A widgetEN')

      await wrapper.get('form input').setValue('Ein Teil')
      await vi.waitFor(() => expect(wrapper.get('.record-title h1').text()).toBe('Ein Teil'))
      expect(wrapper.find('.record-title .title-locale').exists()).toBe(false)
      wrapper.unmount()
    },
  )
})

describe('the record page delete gate', () => {
  const unregisterAll: (() => void)[] = []

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    schemaState.collection = {
      ...schemaState.collection,
      capabilities: widgetsCapabilities(false),
      workflow: undefined,
    }
    schemaState.locales = ['en']
  })

  it('asks on cancel about the input that would be lost, not about unchanged fields', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/widgets/w1', { method: 'GET', handler: () => baseRecord() }))
    const upload = await mountSuspended(
      defineComponent({
        setup() {
          useUnsavedGuard(
            () => true,
            () => ({ title: 'upload', text: '', confirm: 'leave', keep: 'stay' }),
          )
          return () => h('div')
        },
      }),
    )
    const wrapper = await mountSuspended(RecordPage)
    await vi.waitFor(() => expect(wrapper.find('input').exists()).toBe(true))

    await wrapper
      .findAll('button')
      .find((button) => button.text() === en['common.cancel'])
      ?.trigger('click')

    expect((await replyToQuestion(false)).title).toBe('upload')
    wrapper.unmount()
    upload.unmount()
  })

  it('offers no delete without the delete capability', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/widgets/w1', { method: 'GET', handler: () => baseRecord() }))

    const wrapper = await mountSuspended(RecordPage)
    await vi.waitFor(() => expect(wrapper.find('input').exists()).toBe(true))

    expect(wrapper.find(`button[aria-label="${en['common.delete']}"]`).exists()).toBe(false)
    wrapper.unmount()
  })

  it('offers delete with the delete capability', async () => {
    schemaState.collection = { ...schemaState.collection, capabilities: widgetsCapabilities(true) }
    unregisterAll.push(registerEndpoint('/api/admin/widgets/w1', { method: 'GET', handler: () => baseRecord() }))

    const wrapper = await mountSuspended(RecordPage)
    await vi.waitFor(() => expect(wrapper.find('input').exists()).toBe(true))

    expect(wrapper.find(`button[aria-label="${en['common.delete']}"]`).exists()).toBe(true)
    wrapper.unmount()
  })

  function deleteTranslationOnly(translations: Record<string, boolean>, stored: Record<string, boolean>): void {
    schemaState.locales = ['en', 'de']
    schemaState.collection = {
      ...schemaState.collection,
      capabilities: {
        readAny: { method: 'GET', path: '/admin/widgets/:id' },
        update: { method: 'PATCH', path: '/widgets/:id' },
        translationState: { method: 'GET', path: '/admin/translations/of/widgets/:id' },
        deleteTranslation: { method: 'DELETE', path: '/widgets/:id/translations/:locale' },
      },
    }
    const locales = Object.fromEntries(
      Object.entries(stored).map(([locale, there]) => [
        locale,
        { translated: translations[locale] === true, stored: there, changedAt: null, basedOn: null, stale: false },
      ]),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/widgets/w1', {
        method: 'GET',
        handler: () => ({ id: 'w1', title: 'A widget', createdAt: 0, updatedAt: 0, _translations: translations }),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/translations/of/widgets/w1', {
        method: 'GET',
        handler: () => ({ id: 'w1', source: 'en', sourceChangedAt: null, locales }),
      }),
    )
  }

  async function openDelete(wrapper: VueWrapper): Promise<void> {
    await vi.waitFor(() => expect(wrapper.find(`button[aria-label="${en['common.delete']}"]`).exists()).toBe(true))
    await wrapper
      .findAll('button')
      .find((b) => b.attributes('aria-label') === en['common.delete'])
      ?.trigger('click')
  }

  it('keeps offering delete with deleteTranslation alone, without the delete capability', async () => {
    deleteTranslationOnly({ en: true, de: true }, { en: true, de: true })

    const wrapper = await mountSuspended(RecordPage, { attachTo: document.body })
    await openDelete(wrapper)
    await vi.waitFor(() =>
      expect(document.body.textContent).toContain(en['list.deleteTranslationOnly'].replace('{locale}', 'EN')),
    )

    expect(document.body.textContent).not.toContain(en['list.deleteAllLocales'].replace('{locales}', 'EN, DE'))
    wrapper.unmount()
  })

  it('offers to delete a language that was only begun, beside one that is there', async () => {
    deleteTranslationOnly({ en: false, de: true }, { en: true, de: true })

    const wrapper = await mountSuspended(RecordPage, { attachTo: document.body })
    await openDelete(wrapper)

    await vi.waitFor(() =>
      expect(document.body.textContent).toContain(en['list.deleteTranslationOnly'].replace('{locale}', 'EN')),
    )
    wrapper.unmount()
  })

  it('offers no removal of a language nothing is stored in', async () => {
    deleteTranslationOnly({ en: false, de: true }, { en: false, de: true })

    const wrapper = await mountSuspended(RecordPage, { attachTo: document.body })
    await vi.waitFor(() => expect(wrapper.find('input').exists()).toBe(true))
    await flushPromises()

    expect(wrapper.findAll('button').some((b) => b.attributes('aria-label') === en['common.delete'])).toBe(false)
    wrapper.unmount()
  })

  it('offers neither delete nor removing a translation on a translated record to a caller who may only save it', async () => {
    schemaState.locales = ['en', 'de']
    schemaState.collection = { ...schemaState.collection, capabilities: widgetsCapabilities(false) }
    unregisterAll.push(
      registerEndpoint('/api/admin/widgets/w1', {
        method: 'GET',
        handler: () => ({
          id: 'w1',
          title: 'A widget',
          createdAt: 0,
          updatedAt: 0,
          _translations: { en: true, de: true },
        }),
      }),
    )

    const wrapper = await mountSuspended(RecordPage, { attachTo: document.body })
    await vi.waitFor(() => expect(wrapper.find('input').exists()).toBe(true))

    expect(wrapper.findAll('button').some((b) => b.attributes('aria-label') === en['common.delete'])).toBe(false)
    expect(document.body.textContent).not.toContain(en['list.deleteTranslationOnly'].replace('{locale}', 'EN'))
    wrapper.unmount()
  })
})

describe('the record page publish gate', () => {
  const unregisterAll: (() => void)[] = []

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    schemaState.collection = {
      ...schemaState.collection,
      capabilities: widgetsCapabilities(false),
      workflow: undefined,
    }
  })

  it('hides publish on an existing record without the update capability', async () => {
    schemaState.collection = {
      ...schemaState.collection,
      workflow: { field: 'status', live: 'published', draft: 'draft' },
      capabilities: { readAny: { method: 'GET', path: '/admin/widgets/:id' } },
    }
    unregisterAll.push(registerEndpoint('/api/admin/widgets/w1', { method: 'GET', handler: () => baseRecord() }))

    const wrapper = await mountSuspended(RecordPage)
    await vi.waitFor(() => expect(wrapper.find('input').exists()).toBe(true))

    expect(wrapper.text()).not.toContain(en['common.publish'])
    wrapper.unmount()
  })

  it('offers publish on an existing record with the update capability', async () => {
    schemaState.collection = {
      ...schemaState.collection,
      workflow: { field: 'status', live: 'published', draft: 'draft' },
      capabilities: widgetsCapabilities(false),
    }
    unregisterAll.push(registerEndpoint('/api/admin/widgets/w1', { method: 'GET', handler: () => baseRecord() }))

    const wrapper = await mountSuspended(RecordPage)
    await vi.waitFor(() => expect(wrapper.find('input').exists()).toBe(true))

    expect(wrapper.text()).toContain(en['common.publish'])
    wrapper.unmount()
  })
})

describe('delivery derivation from the schema, not the slug field', () => {
  const unregisterAll: (() => void)[] = []

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    schemaState.collection = {
      ...schemaState.collection,
      hasSlug: false,
      published: false,
      capabilities: widgetsCapabilities(false),
      workflow: undefined,
    }
  })

  function saveWithFailedDelivery(publishStatusRequested: { count: number }) {
    unregisterAll.push(registerEndpoint('/api/admin/widgets/w1', { method: 'GET', handler: () => baseRecord() }))
    unregisterAll.push(
      registerEndpoint('/api/widgets/w1', {
        method: 'PATCH',
        handler: async (event) => {
          const body = boundaryCast<Record<string, unknown>>(await readBody(event), 'json')
          return {
            ...baseRecord(),
            ...body,
            _events: {
              status: 'error',
              pipelines: [
                {
                  event: 'page.updated',
                  pipeline: 'publishPage',
                  status: 'error',
                  attempts: 1,
                  dead: false,
                  error: 'boom',
                },
              ],
            },
          }
        },
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/publish-status/widgets/w1', {
        method: 'GET',
        handler: () => {
          publishStatusRequested.count += 1
          return []
        },
      }),
    )
  }

  function newToastsSince(toast: ReturnType<typeof useToast>, idsBefore: ReadonlySet<number>) {
    return toast.items.filter((item) => !idsBefore.has(item.id))
  }

  it('loads no publish status and shows no delivery toast for a collection with a slug but no delivery pipelines', async () => {
    schemaState.collection = {
      ...schemaState.collection,
      hasSlug: true,
      published: false,
      capabilities: widgetsCapabilities(false),
    }
    const publishStatusRequested = { count: 0 }
    saveWithFailedDelivery(publishStatusRequested)
    const toast = useToast()
    const idsBefore = new Set(toast.items.map((item) => item.id))

    const wrapper = await mountSuspended(RecordPage, { attachTo: document.body })
    await vi.waitFor(() => expect(wrapper.find('input').exists()).toBe(true))

    await wrapper.get('input').setValue('Renamed widget')
    await wrapper.get('form').trigger('submit')
    await vi.waitFor(() =>
      expect(document.body.querySelector('.editor-status-sr')?.textContent).toBe(en['editorStatus.detail.saved']),
    )
    await new Promise((resolve) => setTimeout(resolve, 50))

    expect(publishStatusRequested.count).toBe(0)
    expect(document.body.querySelector('.editor-status-live')).toBeNull()
    expect(newToastsSince(toast, idsBefore).some((item) => item.type === 'error')).toBe(false)
    wrapper.unmount()
  })

  it('loads the publish status and shows the delivery toast for a collection whose publish-status pipeline is wired', async () => {
    schemaState.collection = {
      ...schemaState.collection,
      hasSlug: true,
      published: true,
      capabilities: {
        ...widgetsCapabilities(false),
        publishStatus: { method: 'GET', path: '/admin/publish-status/widgets/:id' },
      },
    }
    const publishStatusRequested = { count: 0 }
    saveWithFailedDelivery(publishStatusRequested)
    const toast = useToast()
    const idsBefore = new Set(toast.items.map((item) => item.id))

    const wrapper = await mountSuspended(RecordPage, { attachTo: document.body })
    await vi.waitFor(() => expect(wrapper.find('input').exists()).toBe(true))

    await wrapper.get('input').setValue('Renamed widget')
    await wrapper.get('form').trigger('submit')
    await vi.waitFor(() => expect(newToastsSince(toast, idsBefore).some((item) => item.type === 'error')).toBe(true))

    expect(publishStatusRequested.count).toBeGreaterThan(0)
    wrapper.unmount()
  })

  it('says in the head that the delivery could not be checked, and reads it again on request', async () => {
    schemaState.collection = {
      ...schemaState.collection,
      published: true,
      capabilities: {
        ...widgetsCapabilities(false),
        publishStatus: { method: 'GET', path: '/admin/publish-status/widgets/:id' },
      },
    }
    let answers = false
    unregisterAll.push(registerEndpoint('/api/admin/widgets/w1', { method: 'GET', handler: () => baseRecord() }))
    unregisterAll.push(
      registerEndpoint('/api/admin/publish-status/widgets/w1', {
        method: 'GET',
        handler: () => {
          if (!answers) throw createError({ statusCode: 500, statusMessage: 'broken' })
          return []
        },
      }),
    )

    const wrapper = await mountSuspended(RecordPage, { attachTo: document.body })
    const lamp = () => document.body.querySelector('.editor-status-live')?.textContent?.trim()
    await vi.waitFor(() => expect(lamp()).toBe(en['editorStatus.word.unread']))

    answers = true
    await wrapper.get('.editor-status').trigger('click')
    const button = await vi.waitFor(() => {
      const found = [...document.body.querySelectorAll<HTMLButtonElement>('.editor-status-details button')].find(
        (node) => node.textContent?.trim() === en['common.retry'],
      )
      if (!found) throw new Error('no retry button')
      return found
    })
    button.click()
    await vi.waitFor(() => expect(lamp()).not.toBe(en['editorStatus.word.unread']))
    wrapper.unmount()
  })

  it('still shows the delivery toast for a published collection when the caller lacks the publish-status capability', async () => {
    schemaState.collection = {
      ...schemaState.collection,
      hasSlug: true,
      published: true,
      capabilities: widgetsCapabilities(false),
    }
    const publishStatusRequested = { count: 0 }
    saveWithFailedDelivery(publishStatusRequested)
    const toast = useToast()
    const idsBefore = new Set(toast.items.map((item) => item.id))

    const wrapper = await mountSuspended(RecordPage, { attachTo: document.body })
    await vi.waitFor(() => expect(wrapper.find('input').exists()).toBe(true))

    await wrapper.get('input').setValue('Renamed widget')
    await wrapper.get('form').trigger('submit')
    await vi.waitFor(() => expect(newToastsSince(toast, idsBefore).some((item) => item.type === 'error')).toBe(true))

    expect(publishStatusRequested.count).toBe(0)
    wrapper.unmount()
  })
})

describe('who else has the record open', () => {
  const unregisterAll: (() => void)[] = []

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    schemaState.collection = { ...schemaState.collection, capabilities: widgetsCapabilities(false) }
    navigations.to.length = 0
    navigations.onNavigate = null
    useSigningOut().value = false
    routeQuery.value = {}
    schemaState.locales = ['en']
  })

  function withPresence(): AdminSchema['collections'][number]['capabilities'] {
    return {
      ...widgetsCapabilities(true),
      presence: { method: 'POST', path: '/widgets/:id/presence' },
      leavePresence: { method: 'DELETE', path: '/widgets/:id/presence' },
    }
  }

  function servePresence(present: string[]): { touches: number; leaves: number; background: boolean[] } {
    const seen = { touches: 0, leaves: 0, background: [] as boolean[] }
    unregisterAll.push(
      registerEndpoint('/api/widgets/w1/presence', {
        method: 'POST',
        handler: (event) => {
          seen.touches += 1
          seen.background.push(event.node.req.headers['x-kestrel-background'] === '1')
          return { present }
        },
      }),
      registerEndpoint('/api/widgets/w1/presence', {
        method: 'DELETE',
        handler: () => {
          seen.leaves += 1
          return { ok: true }
        },
      }),
    )
    return seen
  }

  it('tells who else has the record open above the form and in the delete confirmation, and leaves when the editor closes', async () => {
    schemaState.collection = { ...schemaState.collection, capabilities: withPresence() }
    unregisterAll.push(registerEndpoint('/api/admin/widgets/w1', { method: 'GET', handler: () => baseRecord() }))
    const seen = servePresence(['Ada'])

    const wrapper = await mountSuspended(RecordPage, { attachTo: document.body })
    await vi.waitFor(() =>
      expect(wrapper.get('.editor__notices .presence-notice .ui-alert').text()).toContain(
        en['presence.alsoEditing'].replace('{names}', 'Ada'),
      ),
    )
    expect(wrapper.get('.admin-bar').text()).not.toContain('Ada')
    expect(seen.background).toEqual([true])

    const deleteButton = wrapper.findAll('button').find((b) => b.attributes('aria-label') === en['common.delete'])
    await deleteButton?.trigger('click')
    await vi.waitFor(() =>
      expect(document.querySelector('.presence-note')?.textContent).toBe('Also being edited by Ada.'),
    )

    wrapper.unmount()
    await vi.waitFor(() => expect(seen.leaves).toBe(1))
  })

  it('keeps the person present across a language switch, where the new page mounts before the old one goes', async () => {
    schemaState.locales = ['en', 'de']
    schemaState.collection = { ...schemaState.collection, capabilities: withPresence() }
    unregisterAll.push(registerEndpoint('/api/admin/widgets/w1', { method: 'GET', handler: () => baseRecord() }))
    const order: string[] = []
    unregisterAll.push(
      registerEndpoint('/api/widgets/w1/presence', {
        method: 'POST',
        handler: () => {
          order.push('POST')
          return { present: ['Ada'] }
        },
      }),
      registerEndpoint('/api/widgets/w1/presence', {
        method: 'DELETE',
        handler: () => {
          order.push('DELETE')
          return { ok: true }
        },
      }),
    )

    const english = await mountSuspended(RecordPage, { attachTo: document.body })
    await vi.waitFor(() => expect(order).toEqual(['POST']))
    routeQuery.value = { locale: 'de' }
    const german = await mountSuspended(RecordPage, { attachTo: document.body })
    await vi.waitFor(() => expect(order).toEqual(['POST', 'POST']))
    english.unmount()
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(order).toEqual(['POST', 'POST'])
    expect(german.get('.presence-notice .ui-alert').text()).toContain('Ada')

    german.unmount()
    await vi.waitFor(() => expect(order).toEqual(['POST', 'POST', 'DELETE']))
  })

  it('sends no leave once a sign-out is under way, so signing out from the editor lands on the login page once', async () => {
    schemaState.collection = { ...schemaState.collection, capabilities: withPresence() }
    unregisterAll.push(registerEndpoint('/api/admin/widgets/w1', { method: 'GET', handler: () => baseRecord() }))
    unregisterAll.push(registerEndpoint('/api/logout', { method: 'POST', handler: () => ({ ok: true }) }))
    let leaves = 0
    unregisterAll.push(
      registerEndpoint('/api/widgets/w1/presence', { method: 'POST', handler: () => ({ present: ['Ada'] }) }),
      registerEndpoint('/api/widgets/w1/presence', {
        method: 'DELETE',
        handler: (event) => {
          leaves += 1
          event.node.res.statusCode = 401
          return { error: 'not authenticated', code: 'UNAUTHENTICATED', retryable: false }
        },
      }),
    )

    const wrapper = await mountSuspended(RecordPage, { attachTo: document.body })
    await vi.waitFor(() => expect(wrapper.find('.presence-notice .ui-alert').exists()).toBe(true))
    navigations.onNavigate = () => wrapper.unmount()

    await useAuth().logout()
    await new Promise((resolve) => setTimeout(resolve, 50))

    expect(document.querySelector('.record')).toBeNull()
    expect(leaves).toBe(0)
    expect(navigations.to).toEqual(['/admin/login'])
  })

  it('shows no notice while nobody else has the record open', async () => {
    schemaState.collection = { ...schemaState.collection, capabilities: withPresence() }
    unregisterAll.push(registerEndpoint('/api/admin/widgets/w1', { method: 'GET', handler: () => baseRecord() }))
    const seen = servePresence([])

    const wrapper = await mountSuspended(RecordPage, { attachTo: document.body })
    await vi.waitFor(() => expect(seen.touches).toBe(1))
    await vi.waitFor(() => expect(wrapper.find('input').exists()).toBe(true))
    expect(wrapper.find('.presence-notice .ui-alert').exists()).toBe(false)
    wrapper.unmount()
  })

  it('sends nothing and shows nothing without the presence feature', async () => {
    schemaState.collection = { ...schemaState.collection, capabilities: widgetsCapabilities(true) }
    unregisterAll.push(registerEndpoint('/api/admin/widgets/w1', { method: 'GET', handler: () => baseRecord() }))
    const seen = servePresence(['Ada'])

    const wrapper = await mountSuspended(RecordPage, { attachTo: document.body })
    await vi.waitFor(() => expect(wrapper.find('input').exists()).toBe(true))
    const deleteButton = wrapper.findAll('button').find((b) => b.attributes('aria-label') === en['common.delete'])
    await deleteButton?.trigger('click')
    await vi.waitFor(() => expect(document.body.textContent).toContain(en['list.deleteSummaryIrreversible']))

    expect(wrapper.find('.presence-notice .ui-alert').exists()).toBe(false)
    expect(document.querySelector('.presence-note')).toBeNull()
    wrapper.unmount()
    expect(seen).toEqual({ touches: 0, leaves: 0, background: [] })
  })
})
