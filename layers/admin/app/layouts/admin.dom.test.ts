import { computed, nextTick, reactive } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { clearNuxtState } from '#app'
import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { en } from '../i18n/en'
import type { AdminSchema, EventDeliveryStatus } from '#kestrel-admin/types/api'
import AdminLayout from './admin.vue'
import { keyboardFocus } from '../utils/__fixtures__/keyboard-focus'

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

const { rawSchemaState } = vi.hoisted(() => {
  const capabilities: AdminSchema['capabilities'] = {}
  return { rawSchemaState: { capabilities } }
})
const schemaState = reactive(rawSchemaState)

mockNuxtImport('useSchema', () => () => ({
  schema: computed<AdminSchema>(() => ({
    locales: { all: ['en'], primary: 'en', prefixPrimary: false },
    collections: [],
    features: [],
    capabilities: schemaState.capabilities,
  })),
  error: computed(() => null),
  forbidden: computed(() => false),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

mockNuxtImport('useAuth', () => () => ({
  identity: computed(() => ({ id: 'u1', claims: { username: 'ada', roles: ['author'] } })),
  authenticated: computed(() => true),
  username: computed(() => 'ada'),
  error: computed(() => null),
  checkSession: () => Promise.resolve(true),
  ensureSession: () => Promise.resolve(true),
  login: () => Promise.resolve(true),
  logout: () => Promise.resolve(),
  reset: () => {},
  refreshAccess: () => Promise.resolve(),
  changePassword: () => Promise.resolve(),
}))

describe('the admin rail System link', () => {
  const unregisterAll: (() => void)[] = []

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    schemaState.capabilities = {}
  })

  it('is hidden for a role with no visible system tab', async () => {
    unregisterAll.push(registerEndpoint('/api/ready', { method: 'GET', handler: () => ({}) }))
    schemaState.capabilities = {}

    const wrapper = await mountSuspended(AdminLayout, { slots: { default: () => 'content' } })
    expect(wrapper.find('a[href="/admin/system"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('is shown once a capability makes a system tab visible', async () => {
    unregisterAll.push(registerEndpoint('/api/ready', { method: 'GET', handler: () => ({}) }))
    schemaState.capabilities = { listUsers: { method: 'GET', path: '/users' } }

    const wrapper = await mountSuspended(AdminLayout, { slots: { default: () => 'content' } })
    expect(wrapper.find('a[href="/admin/system"]').exists()).toBe(true)
    wrapper.unmount()
  })
})

function accessibleName(element: Element): string {
  const label = element.getAttribute('aria-label')
  if (label) return label
  const parts: string[] = []
  const walk = (node: Node): void => {
    if (node.nodeType === Node.TEXT_NODE) parts.push(node.textContent ?? '')
    else if (node instanceof Element && node.getAttribute('aria-hidden') !== 'true') node.childNodes.forEach(walk)
  }
  element.childNodes.forEach(walk)
  return parts.join(' ').replace(/\s+/g, ' ').trim()
}

describe('the admin rail accessible names', () => {
  const unregisterAll: (() => void)[] = []

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
  })

  async function mountRail() {
    unregisterAll.push(registerEndpoint('/api/ready', { method: 'GET', handler: () => ({}) }))
    return mountSuspended(AdminLayout, { slots: { default: () => 'content' } })
  }

  it('names the brand link after its visible text', async () => {
    const wrapper = await mountRail()
    const brand = wrapper.get('.rail__brand').element
    expect(accessibleName(brand)).toBe('Kestrel')
    expect(brand.hasAttribute('aria-label')).toBe(false)
    wrapper.unmount()
  })

  it('marks the tab with the mark of the brand, in the admin only', async () => {
    const wrapper = await mountRail()
    await vi.waitFor(() => {
      const icon = document.head.querySelector<HTMLLinkElement>('link[rel="icon"]')
      expect(icon?.getAttribute('type')).toBe('image/svg+xml')
      expect(icon?.getAttribute('href')?.startsWith('data:image/svg+xml,')).toBe(true)
    })
    wrapper.unmount()
    await vi.waitFor(() => expect(document.head.querySelector('link[rel="icon"]')).toBeNull())
  })

  it('writes the product name in capitals', async () => {
    const wrapper = await mountRail()
    expect(wrapper.get('.rail__brand-word').text()).toBe('Kestrel')
    wrapper.unmount()
  })

  it('keeps the account out of the rail, which ends in the collapse toggle', async () => {
    const wrapper = await mountRail()
    expect(wrapper.find('.admin-account__trigger').exists()).toBe(false)
    expect(wrapper.get('.rail__tools').findAll('button')).toHaveLength(1)
    wrapper.unmount()
  })

  it('keeps the names while the rail is collapsed', async () => {
    document.cookie = 'kestrel-rail-collapsed=1; path=/'
    try {
      const wrapper = await mountRail()
      expect(accessibleName(wrapper.get('.rail__brand').element)).toBe('Kestrel')
      wrapper.unmount()
    } finally {
      document.cookie = 'kestrel-rail-collapsed=; path=/; max-age=0'
    }
  })
})

describe('the admin rail system mark', () => {
  const unregisterAll: (() => void)[] = []
  const initial: EventDeliveryStatus = { dead: 3, scope: 'store', since: null, lastDeadAt: null }
  const delivery = { calls: 0, status: initial }
  const images = { variants: 0 }
  const needs = (...areas: string[]) => en['nav.systemAttention'].replace('{areas}', areas.join(', '))
  const EVENTS = { method: 'GET' as const, path: '/admin/events/delivery' }
  const IMAGES = { method: 'GET' as const, path: '/admin/images/status' }

  beforeEach(() => {
    delivery.calls = 0
    delivery.status = initial
    images.variants = 0
    schemaState.capabilities = { eventsDeliveryStatus: EVENTS, imagesStatus: IMAGES }
    unregisterAll.push(registerEndpoint('/api/ready', { method: 'GET', handler: () => ({}) }))
    unregisterAll.push(
      registerEndpoint('/api/admin/events/delivery', {
        method: 'GET',
        handler: () => {
          delivery.calls += 1
          return delivery.status
        },
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/images/status', {
        method: 'GET',
        handler: () => ({ failed: { variants: images.variants, recent: [] } }),
      }),
    )
  })

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    schemaState.capabilities = {}
    clearNuxtState(['kestrel-admin-system-answers', 'kestrel-admin-system-order'])
  })

  async function mountRail() {
    const wrapper = await mountSuspended(AdminLayout, { attachTo: document.body, slots: { default: () => 'content' } })
    await new Promise((resolve) => setTimeout(resolve, 50))
    await flushPromises()
    return wrapper
  }

  it('counts the areas with something to do on the System link, not their entries', async () => {
    images.variants = 140
    const wrapper = await mountRail()
    const badge = wrapper.get('a[href="/admin/system"]').get('.ui-badge')
    expect(badge.attributes('data-variant')).toBe('counter')
    expect(badge.text()).toBe('2')
    wrapper.unmount()
  })

  it('names the only area that has failed images', async () => {
    delivery.status = { ...initial, dead: 0 }
    images.variants = 2
    const wrapper = await mountRail()
    const link = wrapper.get('a[href="/admin/system"]')
    expect(link.get('.ui-badge').text()).toBe('1')
    expect(accessibleName(link.element)).toBe(`System ${needs(en['system.tabs.images'])}`)
    wrapper.unmount()
  })

  it('names the link after its label and the areas and announces nothing by itself', async () => {
    images.variants = 1
    const wrapper = await mountRail()
    const link = wrapper.get('a[href="/admin/system"]').element
    expect(accessibleName(link)).toBe(`System ${needs(en['system.tabs.events'], en['system.tabs.images'])}`)
    expect(link.hasAttribute('aria-label')).toBe(false)
    expect(link.querySelector('[aria-live], [role="status"], [role="alert"]')).toBeNull()
    wrapper.unmount()
  })

  it('names the areas in the tooltip of the wide rail too', async () => {
    const wrapper = await mountRail()
    await keyboardFocus(wrapper.get('a[href="/admin/system"]'))
    await vi.waitFor(() =>
      expect(document.body.querySelector('.ui-tooltip')?.textContent).toContain(needs(en['system.tabs.events'])),
    )
    wrapper.unmount()
  })

  it('shows the number in the warning tone', async () => {
    const wrapper = await mountRail()
    expect(wrapper.get('a[href="/admin/system"]').get('.ui-badge').attributes('data-tone')).toBe('warning')
    wrapper.unmount()
  })

  it('keeps the name of the link and names the areas in the tooltip when the rail is collapsed', async () => {
    document.cookie = 'kestrel-rail-collapsed=1; path=/'
    try {
      const wrapper = await mountRail()
      const link = wrapper.get('a[href="/admin/system"]')
      expect(accessibleName(link.element)).toBe(`System ${needs(en['system.tabs.events'])}`)
      await keyboardFocus(link)
      await vi.waitFor(() =>
        expect(document.body.querySelector('.ui-tooltip')?.textContent).toContain(needs(en['system.tabs.events'])),
      )
      wrapper.unmount()
    } finally {
      document.cookie = 'kestrel-rail-collapsed=; path=/; max-age=0'
    }
  })

  it('shows no badge while nothing is to do', async () => {
    delivery.status = { dead: 0, scope: 'store', since: null, lastDeadAt: null }
    const wrapper = await mountRail()
    const link = wrapper.get('a[href="/admin/system"]')
    expect(link.find('.ui-badge').exists()).toBe(false)
    expect(accessibleName(link.element)).toBe('System')
    wrapper.unmount()
  })

  it('shows no badge for a failure count that covers this process only', async () => {
    delivery.status = { dead: 2, scope: 'process', since: 1, lastDeadAt: 1 }
    const wrapper = await mountRail()
    expect(wrapper.get('a[href="/admin/system"]').find('.ui-badge').exists()).toBe(false)
    wrapper.unmount()
  })

  it('sends no request and shows no badge without the rights to ask', async () => {
    schemaState.capabilities = { listUsers: { method: 'GET', path: '/users' } }
    const wrapper = await mountSuspended(AdminLayout, { slots: { default: () => 'content' } })
    await nextTick()
    expect(delivery.calls).toBe(0)
    expect(wrapper.get('a[href="/admin/system"]').find('.ui-badge').exists()).toBe(false)
    wrapper.unmount()
  })
})

describe('the admin frame', () => {
  const unregisterAll: (() => void)[] = []

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    document.cookie = 'kestrel-rail-collapsed=; path=/; max-age=0'
    document.body.innerHTML = ''
  })

  async function mountFrame() {
    unregisterAll.push(registerEndpoint('/api/ready', { method: 'GET', handler: () => ({}) }))
    return mountSuspended(AdminLayout, { attachTo: document.body, slots: { default: () => 'content' } })
  }

  it('starts with a skip link to the main region', async () => {
    const wrapper = await mountFrame()
    const skip = wrapper.get('.admin__skip')
    expect(skip.attributes('href')).toBe('#admin-main')
    expect(skip.text()).toBe(en['a11y.skipToContent'])
    expect(wrapper.get('main#admin-main').attributes('tabindex')).toBe('-1')
    wrapper.unmount()
  })

  it('puts every rail entry into one main navigation landmark', async () => {
    schemaState.capabilities = { listUsers: { method: 'GET', path: '/users' } }
    const wrapper = await mountFrame()
    const navs = wrapper.findAll('nav')
    expect(navs).toHaveLength(1)
    expect(navs[0]?.attributes('aria-label')).toBe(en['nav.main'])
    expect(navs[0]?.find('a.rail__item--dashboard').exists()).toBe(true)
    expect(navs[0]?.find('a[href="/admin/system"]').exists()).toBe(true)
    wrapper.unmount()
    schemaState.capabilities = {}
  })

  it('names a collapsed rail entry in a tooltip on keyboard focus', async () => {
    document.cookie = 'kestrel-rail-collapsed=1; path=/'
    const wrapper = await mountFrame()
    const dashboard = wrapper.get('a.rail__item--dashboard')
    expect(dashboard.attributes('title')).toBeUndefined()
    await keyboardFocus(dashboard)
    const label = dashboard.get('.rail__label').text()
    await vi.waitFor(() => expect(document.body.querySelector('.ui-tooltip')?.textContent).toContain(label))
    wrapper.unmount()
  })

  it('shows no tooltip on an expanded rail entry, whose label is visible', async () => {
    const wrapper = await mountFrame()
    await keyboardFocus(wrapper.get('a.rail__item--dashboard'))
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(document.body.querySelector('.ui-tooltip')).toBeNull()
    wrapper.unmount()
  })

  it('labels the collapse toggle with a visible word its accessible name contains', async () => {
    const wrapper = await mountFrame()
    const toggle = wrapper.get('button.rail__toggle')
    expect(toggle.text()).toBe(en['a11y.railCollapse'])
    expect(toggle.attributes('aria-label')).toBe(en['a11y.collapseSidebar'])
    await toggle.trigger('click')
    expect(wrapper.get('button.rail__toggle').text()).toBe(en['a11y.railExpand'])
    expect(wrapper.get('button.rail__toggle').attributes('aria-label')).toBe(en['a11y.expandSidebar'])
    expect(wrapper.get('.admin').classes()).toContain('admin--rail-collapsed')
    wrapper.unmount()
  })
})

describe('resizing the admin rail', () => {
  const unregisterAll: (() => void)[] = []
  const wrappers: Array<{ unmount: () => void }> = []

  afterEach(() => {
    for (const wrapper of wrappers.splice(0)) wrapper.unmount()
    unregisterAll.splice(0).forEach((unregister) => unregister())
    document.cookie = 'kestrel-rail-width=; Max-Age=0; path=/'
    document.cookie = 'kestrel-rail-collapsed=; Max-Age=0; path=/'
    clearNuxtState()
  })

  async function mountRail(options: { phone?: boolean } = {}) {
    const media = window.matchMedia
    window.matchMedia = (query: string): MediaQueryList => ({
      ...media(query),
      matches: options.phone === true && query === '(max-width: 640px)',
    })
    unregisterAll.push(registerEndpoint('/api/ready', { method: 'GET', handler: () => ({}) }))
    const wrapper = await mountSuspended(AdminLayout, { attachTo: document.body, slots: { default: () => 'content' } })
    wrappers.push(wrapper)
    await nextTick()
    return wrapper
  }

  type Frame = Awaited<ReturnType<typeof mountRail>>
  const handle = (wrapper: Frame) => wrapper.get('[role="separator"]')
  const now = (wrapper: Frame) => handle(wrapper).attributes('aria-valuenow')
  const railStyle = (wrapper: Frame) => wrapper.get('.admin__rail').attributes('style') ?? ''

  it('offers a named, focusable separator with its range at the edge of the rail', async () => {
    const wrapper = await mountRail()
    const attributes = handle(wrapper).attributes()

    expect(attributes).toMatchObject({
      tabindex: '0',
      'aria-orientation': 'vertical',
      'aria-label': en['a11y.railResize'],
      'aria-controls': 'admin-rail',
      'aria-valuemin': '176',
      'aria-valuemax': '320',
      'aria-valuenow': '208',
    })
    expect(railStyle(wrapper)).not.toContain('--admin-rail-width')
  })

  it('steps by 16 px with the arrow keys, jumps to the ends with Home and End and stays in the range', async () => {
    const wrapper = await mountRail()

    await handle(wrapper).trigger('keydown', { key: 'ArrowRight' })
    expect(now(wrapper)).toBe('224')
    expect(railStyle(wrapper)).toContain('--admin-rail-width: 224px')
    await handle(wrapper).trigger('keydown', { key: 'ArrowLeft' })
    await handle(wrapper).trigger('keydown', { key: 'ArrowLeft' })
    expect(now(wrapper)).toBe('192')
    await handle(wrapper).trigger('keydown', { key: 'Home' })
    expect(now(wrapper)).toBe('176')
    await handle(wrapper).trigger('keydown', { key: 'ArrowLeft' })
    expect(now(wrapper)).toBe('176')
    await handle(wrapper).trigger('keydown', { key: 'End' })
    await handle(wrapper).trigger('keydown', { key: 'ArrowRight' })
    expect(now(wrapper)).toBe('320')
  })

  it('leaves arrow keys with a modifier to the browser', async () => {
    const wrapper = await mountRail()

    await handle(wrapper).trigger('keydown', { key: 'ArrowLeft', altKey: true })

    expect(now(wrapper)).toBe('208')
  })

  it('follows a pointer drag from where it grabbed the handle and stops at the release', async () => {
    const wrapper = await mountRail()

    await handle(wrapper).trigger('pointerdown', { button: 0, clientX: 212, pointerId: 1 })
    await handle(wrapper).trigger('pointermove', { clientX: 260, pointerId: 1 })
    expect(now(wrapper)).toBe('256')
    expect(wrapper.get('.admin__rail').classes()).toContain('admin__rail--resizing')
    await handle(wrapper).trigger('pointermove', { clientX: 900, pointerId: 1 })
    expect(now(wrapper)).toBe('320')
    await handle(wrapper).trigger('pointerup', { clientX: 900, pointerId: 1 })
    await handle(wrapper).trigger('pointermove', { clientX: 230, pointerId: 1 })
    expect(now(wrapper)).toBe('320')
    expect(wrapper.get('.admin__rail').classes()).not.toContain('admin__rail--resizing')
  })

  it('does not drag with a secondary button', async () => {
    const wrapper = await mountRail()

    await handle(wrapper).trigger('pointerdown', { button: 2, clientX: 208, pointerId: 1 })
    await handle(wrapper).trigger('pointermove', { clientX: 260, pointerId: 1 })

    expect(now(wrapper)).toBe('208')
  })

  it('goes to the next width on a click without a drag', async () => {
    const wrapper = await mountRail()
    const click = async () => {
      await handle(wrapper).trigger('pointerdown', { button: 0, clientX: 212, pointerId: 1 })
      await handle(wrapper).trigger('pointermove', { clientX: 213, pointerId: 1 })
      await handle(wrapper).trigger('pointerup', { clientX: 213, pointerId: 1 })
    }

    const seen: (string | undefined)[] = []
    for (let index = 0; index < 4; index += 1) {
      await click()
      seen.push(now(wrapper))
    }

    expect(seen).toEqual(['264', '320', '176', '208'])
  })

  it('takes no width from a press the browser cancels', async () => {
    const wrapper = await mountRail()

    await handle(wrapper).trigger('pointerdown', { button: 0, clientX: 212, pointerId: 1 })
    await handle(wrapper).trigger('pointercancel', { pointerId: 1 })

    expect(now(wrapper)).toBe('208')
  })

  it('shows at most a third of a narrow window and keeps the remembered width', async () => {
    const full = window.innerWidth
    document.cookie = 'kestrel-rail-width=320; path=/'
    try {
      window.innerWidth = 700
      const wrapper = await mountRail()

      expect(now(wrapper)).toBe('233')
      expect(handle(wrapper).attributes('aria-valuemax')).toBe('233')
      expect(railStyle(wrapper)).toContain('--admin-rail-width: 233px')

      window.innerWidth = 1440
      window.dispatchEvent(new Event('resize'))
      await nextTick()

      expect(now(wrapper)).toBe('320')
      expect(document.cookie).toContain('kestrel-rail-width=320')
    } finally {
      window.innerWidth = full
    }
  })

  it('remembers the width in this browser', async () => {
    const wrapper = await mountRail()
    await handle(wrapper).trigger('keydown', { key: 'ArrowRight' })
    await vi.waitFor(() => expect(document.cookie).toContain('kestrel-rail-width=224'))
  })

  it.each([
    ['240', '240'],
    ['90', '176'],
    ['4000', '320'],
    ['wide', '208'],
  ])('reads a remembered width of %s as %s', async (stored, shown) => {
    document.cookie = `kestrel-rail-width=${stored}; path=/`
    const wrapper = await mountRail()

    expect(now(wrapper)).toBe(shown)
  })

  it('has no handle while the rail is collapsed', async () => {
    document.cookie = 'kestrel-rail-collapsed=true; path=/'
    const wrapper = await mountRail()

    expect(wrapper.find('[role="separator"]').exists()).toBe(false)
  })

  it('has no handle on a phone, where the open rail keeps its standard width', async () => {
    const wrapper = await mountRail({ phone: true })

    expect(wrapper.find('[role="separator"]').exists()).toBe(false)
    await wrapper.get('button.rail__toggle').trigger('click')
    expect(wrapper.find('[role="separator"]').exists()).toBe(false)
  })
})
