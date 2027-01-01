import { computed, defineComponent, h, nextTick, onMounted, reactive, ref } from 'vue'
import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AdminSchema, EventDeliveryStatus, EventsQueueStatus } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import { boundaryCast } from '#kestrel/cast'
import SystemPage from './system.vue'
import { useSystemAttention } from '../../composables/useSystemAttention'
import SingletonEditor from '../../components/SingletonEditor.vue'

const { rawSchemaState } = vi.hoisted(() => {
  const capabilities: AdminSchema['capabilities'] = {
    eventsDeliveryStatus: { method: 'GET', path: '/admin/events/delivery' },
  }
  const collections: AdminSchema['collections'] = []
  const features: AdminSchema['features'] = []
  return { rawSchemaState: { capabilities, collections, features, presenceInLists: false } }
})
const schemaState = reactive(rawSchemaState)

mockNuxtImport('useSchema', () => () => ({
  schema: computed<AdminSchema>(() => ({
    locales: { all: ['en'], primary: 'en', prefixPrimary: false },
    collections: schemaState.collections,
    features: schemaState.features,
    presenceInLists: schemaState.presenceInLists,
    capabilities: schemaState.capabilities,
  })),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

describe('the system page Events tab', () => {
  const unregisterAll: (() => void)[] = []

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    schemaState.capabilities = { eventsDeliveryStatus: { method: 'GET', path: '/admin/events/delivery' } }
  })

  it('mounts the inline events view when the schema offers no queue capability', async () => {
    const status: EventDeliveryStatus = { dead: 0, scope: 'process', since: Date.now(), lastDeadAt: null }
    unregisterAll.push(registerEndpoint('/api/admin/events/delivery', { method: 'GET', handler: () => status }))

    const wrapper = await mountSuspended(SystemPage, { route: { path: '/admin/system', query: { tab: 'events' } } })
    await vi.waitFor(() => expect(wrapper.find('.events-inline').exists()).toBe(true))
    expect(wrapper.find('.events').exists()).toBe(false)
    wrapper.unmount()
  })

  it('shows a loading line in the panel while the tab loads its data', async () => {
    unregisterAll.push(
      registerEndpoint('/api/admin/events/delivery', { method: 'GET', handler: () => new Promise(() => {}) }),
    )

    const wrapper = await mountSuspended(SystemPage, { route: { path: '/admin/system', query: { tab: 'events' } } })
    await vi.waitFor(() => expect(wrapper.get('.system__loading').text()).toContain('Loading'))
    expect(wrapper.find('.events-inline').exists()).toBe(false)
    wrapper.unmount()
  })

  it('mounts the queue events view when the schema offers eventsQueueStatus', async () => {
    schemaState.capabilities = {
      eventsDeliveryStatus: { method: 'GET', path: '/admin/events/delivery' },
      eventsQueueStatus: { method: 'GET', path: '/admin/events/status' },
      eventsDead: { method: 'GET', path: '/admin/events/dead' },
    }
    const queueStatus: EventsQueueStatus = {
      pending: 0,
      running: 0,
      dead: 0,
      done24h: 0,
      oldestPendingAt: null,
      worker: { running: true, lastTickAt: null, blocked: null },
      lanes: {},
    }
    unregisterAll.push(registerEndpoint('/api/admin/events/status', { method: 'GET', handler: () => queueStatus }))
    unregisterAll.push(registerEndpoint('/api/admin/events/dead', { method: 'GET', handler: () => ({ items: [] }) }))

    const wrapper = await mountSuspended(SystemPage, { route: { path: '/admin/system', query: { tab: 'events' } } })
    await vi.waitFor(() => expect(wrapper.find('.events').exists()).toBe(true))
    expect(wrapper.find('.events-inline').exists()).toBe(false)
    wrapper.unmount()
  })
})

describe('the system page tabs after a capability is lost', () => {
  const unregisterAll: (() => void)[] = []

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    schemaState.capabilities = { eventsDeliveryStatus: { method: 'GET', path: '/admin/events/delivery' } }
  })

  it('moves focus to the page heading when the active tab disappears from under it', async () => {
    schemaState.capabilities = {
      eventsDeliveryStatus: { method: 'GET', path: '/admin/events/delivery' },
      listUsers: { method: 'GET', path: '/users' },
    }
    unregisterAll.push(registerEndpoint('/api/users', { method: 'GET', handler: () => [] }))
    const status: EventDeliveryStatus = { dead: 0, scope: 'process', since: Date.now(), lastDeadAt: null }
    unregisterAll.push(registerEndpoint('/api/admin/events/delivery', { method: 'GET', handler: () => status }))

    const wrapper = await mountSuspended(SystemPage, {
      attachTo: document.body,
      route: { path: '/admin/system', query: { tab: 'users' } },
    })
    expect(wrapper.find('#system-panel-users').exists()).toBe(true)

    schemaState.capabilities = { eventsDeliveryStatus: { method: 'GET', path: '/admin/events/delivery' } }
    await nextTick()
    await nextTick()

    expect(wrapper.find('#system-panel-users').exists()).toBe(false)
    expect(document.activeElement).toBe(wrapper.get('.system__title').element)
    wrapper.unmount()
  })

  it('leaves focus alone when the caller switches tabs themselves', async () => {
    schemaState.capabilities = {
      eventsDeliveryStatus: { method: 'GET', path: '/admin/events/delivery' },
      listUsers: { method: 'GET', path: '/users' },
    }
    unregisterAll.push(registerEndpoint('/api/users', { method: 'GET', handler: () => [] }))
    const status: EventDeliveryStatus = { dead: 0, scope: 'process', since: Date.now(), lastDeadAt: null }
    unregisterAll.push(registerEndpoint('/api/admin/events/delivery', { method: 'GET', handler: () => status }))

    const wrapper = await mountSuspended(SystemPage, {
      attachTo: document.body,
      route: { path: '/admin/system', query: { tab: 'users' } },
    })
    await wrapper.get('#system-tab-events').trigger('click')
    await nextTick()
    await nextTick()

    expect(document.activeElement).not.toBe(wrapper.get('.system__title').element)
    wrapper.unmount()
  })
})

describe('a direct visit to /admin/system with no visible tab', () => {
  afterEach(() => {
    schemaState.capabilities = { eventsDeliveryStatus: { method: 'GET', path: '/admin/events/delivery' } }
  })

  it('shows the same capability-unavailable text other gated pages use, not an empty-tabs message', async () => {
    schemaState.capabilities = {}

    const wrapper = await mountSuspended(SystemPage, { route: { path: '/admin/system', query: {} } })
    expect(wrapper.find('.system__tabs').exists()).toBe(false)
    expect(wrapper.get('.system__missing').text()).toBe(en['capability.unavailable'])
    wrapper.unmount()
  })
})

describe('the system page settings tab', () => {
  afterEach(() => {
    schemaState.collections = []
  })

  it('renders the settings actions in the page bar, from the editor the singleton editor exposes, and no bar of its own', async () => {
    schemaState.collections = boundaryCast<AdminSchema['collections']>(
      [
        {
          name: 'settings',
          mode: 'single',
          placement: 'system',
          translatable: false,
          routed: false,
          published: false,
          hasSlug: false,
          seo: false,
          status: false,
          layoutField: false,
          blocks: { enabled: false },
          editor: 'fields',
          nav: false,
          fields: {},
          label: { singular: 'Settings' },
          capabilities: { get: { method: 'GET', path: '/admin/settings' } },
        },
      ],
      'json',
    )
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
    const bars: unknown[] = []
    const SingletonStub = defineComponent({
      props: { bar: { type: Boolean, default: true } },
      setup(props, { expose }) {
        bars.push(props.bar)
        expose({
          editor: {
            canWrite: true,
            canSave: true,
            saving: false,
            dirty: true,
            canUndo: false,
            canRedo: false,
            undo: () => {},
            redo: () => {},
            workflow: undefined,
            savedStatus: '',
            gone: false,
            canRecreate: false,
            formId: 'singleton-editor',
          },
        })
        return () => h('div', { class: 'singleton-stub' })
      },
    })
    const wrapper = await mountSuspended(SystemPage, {
      route: { path: '/admin/system', query: { tab: 'settings' } },
      global: { stubs: { KestrelSingletonEditor: SingletonStub } },
    })
    await nextTick()
    expect(bars).toEqual([false])
    expect(wrapper.findAll('.admin-bar')).toHaveLength(1)
    expect(wrapper.get('.admin-bar button[type="submit"]').attributes('form')).toBe('singleton-editor')
    wrapper.unmount()
  })

  it('opens the form of a single anew when the address names another language', async () => {
    schemaState.collections = boundaryCast<AdminSchema['collections']>(
      [
        {
          name: 'settings',
          mode: 'single',
          placement: 'system',
          translatable: true,
          blocks: { enabled: false },
          editor: 'fields',
          fields: {},
          capabilities: { get: { method: 'GET', path: '/admin/settings' } },
        },
      ],
      'json',
    )
    const opened: (string | undefined)[] = []
    const LocaleStub = defineComponent({
      props: { localeParam: { type: String, default: undefined } },
      setup(props) {
        opened.push(props.localeParam)
        return () => h('div')
      },
    })
    const wrapper = await mountSuspended(SystemPage, { global: { stubs: { KestrelSingletonEditor: LocaleStub } } })
    const address = (locale: string) => useRouter().replace({ query: { tab: 'settings', locale } })
    await vi.waitFor(() => expect(opened).toHaveLength(1))

    await address('de')
    await vi.waitFor(() => expect(opened.at(-1)).toBe('de'))
    await address('en')
    await vi.waitFor(() => expect(opened.at(-1)).toBe('en'))
    wrapper.unmount()
  })

  it('keeps the actions of the active singleton in the page bar across tab switches', async () => {
    const singleton = (name: string) => ({
      name,
      mode: 'single',
      placement: 'system',
      translatable: false,
      routed: false,
      published: false,
      hasSlug: false,
      seo: false,
      status: false,
      layoutField: false,
      blocks: { enabled: false },
      editor: 'fields',
      nav: false,
      fields: {},
      label: { singular: name },
      capabilities: { get: { method: 'GET', path: `/admin/${name}` } },
    })
    schemaState.collections = boundaryCast<AdminSchema['collections']>(
      [singleton('settings'), singleton('redirects')],
      'json',
    )
    schemaState.capabilities = { listUsers: { method: 'GET', path: '/admin/users' } }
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
    const LoadingStub = defineComponent({
      props: { collection: { type: String, required: true } },
      setup(props, { expose }) {
        const editor = ref<Record<string, unknown> | null>(null)
        onMounted(() => {
          editor.value = {
            canWrite: true,
            canSave: true,
            saving: false,
            dirty: true,
            canUndo: false,
            canRedo: false,
            undo: () => {},
            redo: () => {},
            workflow: undefined,
            savedStatus: '',
            gone: false,
            canRecreate: false,
            formId: `form-${props.collection}`,
          }
        })
        expose({ editor })
        return () => h('div')
      },
    })
    const wrapper = await mountSuspended(SystemPage, {
      route: { path: '/admin/system', query: { tab: 'settings' } },
      global: { stubs: { KestrelSingletonEditor: LoadingStub, KestrelSystemUsers: true } },
    })
    const submitForm = () => wrapper.find('.admin-bar button[type="submit"]').attributes('form')
    const visit = async (label: string) => {
      await wrapper
        .findAll('[role="tab"]')
        .find((tab) => tab.text() === label)
        ?.trigger('click')
      await vi.waitFor(() => expect(wrapper.get('[role="tab"][aria-selected="true"]').text()).toBe(label))
      for (let i = 0; i < 4; i++) await nextTick()
    }

    await visit('settings')
    expect(submitForm()).toBe('form-settings')
    await visit('Users')
    expect(wrapper.find('.admin-bar button[type="submit"]').exists()).toBe(false)
    await visit('redirects')
    expect(submitForm()).toBe('form-redirects')
    await visit('settings')
    expect(submitForm()).toBe('form-settings')
    wrapper.unmount()
    schemaState.capabilities = { eventsDeliveryStatus: { method: 'GET', path: '/admin/events/delivery' } }
  })
})

describe('the system page Users tab bar', () => {
  const unregisterAll: (() => void)[] = []

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    schemaState.capabilities = { eventsDeliveryStatus: { method: 'GET', path: '/admin/events/delivery' } }
  })

  async function visitUsers(createUser: boolean) {
    schemaState.capabilities = {
      eventsDeliveryStatus: { method: 'GET', path: '/admin/events/delivery' },
      listUsers: { method: 'GET', path: '/users' },
      ...(createUser ? { createUser: { method: 'POST', path: '/users' } } : {}),
    }
    unregisterAll.push(registerEndpoint('/api/users', { method: 'GET', handler: () => [] }))
    const wrapper = await mountSuspended(SystemPage, {
      attachTo: document.body,
      route: { path: '/admin/system', query: { tab: 'users' } },
    })
    await vi.waitFor(() => expect(wrapper.find('#system-panel-users .users').exists()).toBe(true))
    for (let i = 0; i < 3; i++) await nextTick()
    return wrapper
  }

  it('offers the new-user action in the bar and not in the panel', async () => {
    const wrapper = await visitUsers(true)

    const inBar = wrapper.findAll('.admin-bar button').filter((button) => button.text() === en['users.new'])
    expect(inBar).toHaveLength(1)
    expect(wrapper.find('#system-panel-users').text()).not.toContain(en['users.new'])
    wrapper.unmount()
  })

  it('shows no new-user action to an account that may not create users', async () => {
    const wrapper = await visitUsers(false)

    expect(wrapper.findAll('.admin-bar button').some((button) => button.text() === en['users.new'])).toBe(false)
    wrapper.unmount()
  })

  it('drops the new-user action when the tab is left', async () => {
    const wrapper = await visitUsers(true)

    await wrapper.get('#system-tab-events').trigger('click')
    await vi.waitFor(() =>
      expect(wrapper.get('[role="tab"][aria-selected="true"]').attributes('id')).toBe('system-tab-events'),
    )
    for (let i = 0; i < 3; i++) await nextTick()
    expect(wrapper.findAll('.admin-bar button').some((button) => button.text() === en['users.new'])).toBe(false)
    wrapper.unmount()
  })
})

describe('who else has a single collection open', () => {
  const unregisterAll: (() => void)[] = []

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    schemaState.collections = []
    schemaState.features = []
    schemaState.presenceInLists = false
  })

  const WritableEditor = defineComponent({
    props: { present: { type: Array, default: () => [] } },
    setup(props, { expose }) {
      expose({
        canWrite: true,
        canSave: false,
        saving: false,
        dirty: false,
        canUndo: false,
        canRedo: false,
        undo: () => {},
        redo: () => {},
        workflow: undefined,
        savedStatus: '',
        gone: false,
        canRecreate: false,
        formId: 'singleton-editor',
      })
      return () => h('div', { class: 'stub-present' }, props.present.join(', '))
    },
  })

  function singleWithPresence(name: string, placement: 'system' | 'rail') {
    schemaState.collections = boundaryCast<AdminSchema['collections']>(
      [
        {
          name,
          mode: 'single',
          placement,
          translatable: false,
          routed: false,
          published: false,
          hasSlug: false,
          seo: false,
          status: false,
          layoutField: false,
          blocks: { enabled: false },
          editor: 'fields',
          nav: false,
          fields: {},
          label: { singular: name },
          capabilities: {
            get: { method: 'GET', path: `/admin/${name}` },
            presence: { method: 'POST', path: `/${name}/presence` },
            leavePresence: { method: 'DELETE', path: `/${name}/presence` },
          },
        },
      ],
      'json',
    )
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
    const seen = { touches: 0, leaves: 0 }
    unregisterAll.push(
      registerEndpoint(`/api/${name}/presence`, {
        method: 'POST',
        handler: () => {
          seen.touches += 1
          return { present: ['mara.k'] }
        },
      }),
      registerEndpoint(`/api/${name}/presence`, {
        method: 'DELETE',
        handler: () => {
          seen.leaves += 1
          return { ok: true }
        },
      }),
    )
    return seen
  }

  it('hands the other person to the form of the tab shown, and leaves when the tab closes', async () => {
    const seen = singleWithPresence('settings', 'system')
    const wrapper = await mountSuspended(SystemPage, {
      route: { path: '/admin/system', query: { tab: 'settings' } },
      global: { stubs: { KestrelCollectionEditor: WritableEditor } },
    })
    await vi.waitFor(() => expect(wrapper.find('.stub-present').text()).toBe('mara.k'))
    expect(wrapper.get('.admin-bar').text()).not.toContain('mara.k')
    expect(seen.touches).toBe(1)
    wrapper.unmount()
    await vi.waitFor(() => expect(seen.leaves).toBe(1))
  })

  it('hands the other person to the form of a single collection with its own editor', async () => {
    const seen = singleWithPresence('footer', 'rail')
    const wrapper = await mountSuspended(SingletonEditor, {
      props: { collection: 'footer', title: 'Footer' },
      global: { stubs: { KestrelCollectionEditor: WritableEditor } },
    })
    await vi.waitFor(() => expect(wrapper.find('.stub-present').text()).toBe('mara.k'))
    expect(wrapper.get('.singleton__bar').text()).not.toContain('mara.k')
    wrapper.unmount()
    await vi.waitFor(() => expect(seen.leaves).toBe(1))
  })

  async function settingsTab(inLists: boolean, mayManage: boolean) {
    singleWithPresence('settings', 'system')
    schemaState.features = ['presence']
    schemaState.presenceInLists = inLists
    if (mayManage)
      schemaState.collections = schemaState.collections.map((entry) => ({
        ...entry,
        capabilities: { ...entry.capabilities, set: { method: 'PUT', path: '/settings' } },
      }))
    const wrapper = await mountSuspended(SystemPage, {
      route: { path: '/admin/system', query: { tab: 'settings' } },
      global: { stubs: { KestrelCollectionEditor: WritableEditor } },
    })
    await vi.waitFor(() => expect(wrapper.find('.system__presence-lists').exists()).toBe(true))
    return wrapper
  }

  it('says on the settings tab whether lists and the overview show who is editing, also to an account that may only read', async () => {
    for (const [inLists, value] of [
      [false, en['presence.lists.hidden']],
      [true, en['presence.lists.shown']],
    ] as const) {
      const wrapper = await settingsTab(inLists, false)
      expect(wrapper.get('.system__presence-lists dt').text()).toBe(en['presence.lists.term'])
      expect(wrapper.get('.system__presence-lists dd').text()).toBe(value)
      wrapper.unmount()
      unregisterAll.splice(0).forEach((unregister) => unregister())
    }
  })

  it('tells an account that manages the system where it is set', async () => {
    const wrapper = await settingsTab(true, true)
    expect(wrapper.get('.system__presence-hint').text()).toBe(en['presence.lists.configured'])
    wrapper.unmount()
  })
})

describe('the system page tabs that need something done', () => {
  const unregisterAll: (() => void)[] = []

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    schemaState.capabilities = { eventsDeliveryStatus: { method: 'GET', path: '/admin/events/delivery' } }
    clearNuxtState(['kestrel-admin-system-answers', 'kestrel-admin-system-order'])
  })

  it('marks the affected tab with a text a screen reader reads, and no other', async () => {
    schemaState.capabilities = {
      eventsDeliveryStatus: { method: 'GET', path: '/admin/events/delivery' },
      listUsers: { method: 'GET', path: '/users' },
    }
    unregisterAll.push(registerEndpoint('/api/users', { method: 'GET', handler: () => [] }))
    useSystemAttention().begin('events').answer({ dead: 2, scope: 'store', since: null, lastDeadAt: null })

    const wrapper = await mountSuspended(SystemPage, { route: { path: '/admin/system', query: { tab: 'users' } } })
    await vi.waitFor(() => expect(wrapper.get('#system-tab-events').text()).toContain(en['system.tabAttention']))
    expect(wrapper.get('#system-tab-users').text()).not.toContain(en['system.tabAttention'])
    expect(wrapper.get('#system-tab-events .ui-badge').find('svg').exists()).toBe(true)
    wrapper.unmount()
  })
})
