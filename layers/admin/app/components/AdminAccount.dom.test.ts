import { computed, reactive, ref } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AdminSchema } from '#kestrel-admin/types/api'
import { RAIL_COLLAPSED } from '#kestrel-admin/utils/rail'
import AdminAccount from './AdminAccount.vue'

const { rawState } = vi.hoisted(() => {
  const capabilities: AdminSchema['capabilities'] = {}
  const collections: AdminSchema['collections'] = []
  return { rawState: { capabilities, collections } }
})
const state = reactive(rawState)

mockNuxtImport('useSchema', () => () => ({
  schema: computed<AdminSchema>(() => ({ locales: { all: ['en'], primary: 'en', prefixPrimary: false }, collections: state.collections, features: [], capabilities: state.capabilities })),
  error: computed(() => null),
  forbidden: computed(() => false),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

mockNuxtImport('useAuth', () => () => ({
  username: computed(() => 'ada'),
  logout: () => Promise.resolve(),
}))

const profile: AdminSchema['collections'][number] = {
  name: 'profile',
  mode: 'single',
  translatable: false,
  routed: false,
  published: false,
  hasSlug: false,
  seo: false,
  status: false,
  layoutField: false,
  blocks: { enabled: false },
  editor: 'fields',
  nav: true,
  placement: 'account',
  fields: {},
  fieldLayout: [],
  capabilities: { get: { method: 'GET', path: '/profile' } },
}

const changePassword: AdminSchema['capabilities'] = { changePassword: { method: 'POST', path: '/change-password' } }

async function openMenu(collapsed = false) {
  const wrapper = await mountSuspended(AdminAccount, { attachTo: document.body, global: { provide: { [RAIL_COLLAPSED]: ref(collapsed) } } })
  await wrapper.get('.rail-account__trigger').trigger('keydown', { key: 'Enter' })
  await flushPromises()
  return wrapper
}

function menuChildren(): string[] {
  const menu = document.body.querySelector('.rail-account__menu')
  return [...(menu?.children ?? [])].map((child) => (child.classList.contains('rail-account__sep') ? 'sep' : 'item'))
}

describe('the account menu separators', () => {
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

  afterEach(() => {
    state.capabilities = {}
    state.collections = []
    document.body.innerHTML = ''
  })

  it.each([
    ['with a password entry and an account collection', changePassword, [profile]],
    ['with a password entry and no account collection', changePassword, []],
    ['without a password entry and with an account collection', {}, [profile]],
    ['without a password entry and without an account collection', {}, []],
  ] as const)('never puts two separators next to each other %s', async (_label, capabilities, collections) => {
    state.capabilities = { ...capabilities }
    state.collections = [...collections]
    const wrapper = await openMenu()
    const children = menuChildren()
    expect(children.length).toBeGreaterThan(0)
    expect(children.filter((kind, index) => kind === 'sep' && children[index - 1] === 'sep')).toEqual([])
    wrapper.unmount()
  })

  it('shows exactly one separator between the theme entry and the account collections without a password entry', async () => {
    state.collections = [profile]
    const wrapper = await openMenu()
    const children = menuChildren()
    const theme = children.length - 1 - [...children].reverse().indexOf('sep')
    expect(children.slice(theme - 1, theme + 2)).toEqual(['item', 'sep', 'item'])
    wrapper.unmount()
  })

  it('gives the password entry its own icon, not the one of the settings entry', async () => {
    state.capabilities = changePassword
    state.collections = [{ ...profile, label: { singular: 'Settings', plural: 'Settings' }, icon: 'settings' }]
    const wrapper = await openMenu()
    const icons = [...document.body.querySelectorAll('.rail-account__item .rail-account__item-icon')].map((icon) => icon.getAttribute('data-icon'))
    expect(icons).toContain('lock')
    expect(icons.filter((icon) => icon === 'settings')).toHaveLength(1)
    wrapper.unmount()
  })

  it('opens above the trigger at its width in the expanded rail and beside the collapsed rail', async () => {
    const expanded = await openMenu()
    const above = document.body.querySelector('.rail-account__menu')
    expect(above?.getAttribute('data-side')).toBe('top')
    expect(above?.classList.contains('rail-account__menu--beside')).toBe(false)
    expanded.unmount()
    document.body.innerHTML = ''

    const collapsed = await openMenu(true)
    const beside = document.body.querySelector('.rail-account__menu')
    expect(beside?.getAttribute('data-side')).toBe('right')
    expect(beside?.classList.contains('rail-account__menu--beside')).toBe(true)
    collapsed.unmount()
  })

  it('marks the chosen language with a check and its checked state, not by tint alone', async () => {
    const wrapper = await openMenu()
    const checked = [...document.body.querySelectorAll('.rail-account__item[aria-checked="true"]')]
    expect(checked).toHaveLength(1)
    expect(checked[0]?.querySelector('.rail-account__check [data-icon="check"]')).not.toBeNull()
    wrapper.unmount()
  })
})
