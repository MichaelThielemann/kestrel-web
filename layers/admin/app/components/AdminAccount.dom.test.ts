import { computed, defineComponent, h, reactive } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AdminSchema } from '#kestrel-admin/types/api'
import { useRouter } from '#imports'
import { currentQuestion, type Question } from '../composables/useConfirmQuestion'
import { allowDiscard, useUnsavedGuard } from '../composables/useUnsavedGuard'
import { useT } from '../composables/useT'
import { replyToQuestion } from '../utils/__fixtures__/answer-question'
import { leaveAndStay } from '../utils/__fixtures__/leave-page'
import { mountOnPage } from '../utils/__fixtures__/mount-on-page'
import {
  changesQuestion,
  exportQuestion,
  fileQuestion,
  importUploadQuestion,
  inputQuestion,
  uploadQuestion,
} from '../utils/questions'
import AdminAccount from './AdminAccount.vue'

const { rawState, logout } = vi.hoisted(() => {
  const capabilities: AdminSchema['capabilities'] = {}
  const collections: AdminSchema['collections'] = []
  return {
    rawState: { capabilities, collections },
    logout: vi.fn((_options?: { beforeLeaving?: () => void }) => Promise.resolve()),
  }
})
const state = reactive(rawState)

mockNuxtImport('useSchema', () => () => ({
  schema: computed<AdminSchema>(() => ({
    locales: { all: ['en'], primary: 'en', prefixPrimary: false },
    collections: state.collections,
    features: [],
    capabilities: state.capabilities,
  })),
  error: computed(() => null),
  forbidden: computed(() => false),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

mockNuxtImport('useAuth', () => () => ({
  username: computed(() => 'ada'),
  logout,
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

async function openMenu() {
  const wrapper = await mountSuspended(AdminAccount, { attachTo: document.body })
  await wrapper.get('.admin-account__trigger').trigger('keydown', { key: 'Enter' })
  await flushPromises()
  return wrapper
}

function menuChildren(): string[] {
  const menu = document.body.querySelector('.admin-account__menu')
  return [...(menu?.children ?? [])].map((child) => (child.classList.contains('ui-menu__sep') ? 'sep' : 'item'))
}

async function chooseSignOut() {
  document.body
    .querySelector('.admin-account__trigger')
    ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  await flushPromises()
  document.body.querySelector<HTMLElement>('.admin-account__menu .ui-menu__item--danger')?.click()
  await flushPromises()
}

type Asks = (t: ReturnType<typeof useT>['t']) => Question

async function mountWithInput(isUnsaved: () => boolean, asks: Asks = (t) => changesQuestion(t, 'Front page')) {
  const Host = defineComponent({
    setup() {
      const { t } = useT()
      useUnsavedGuard(isUnsaved, () => asks(t))
      return () => h(AdminAccount)
    },
  })
  return mountOnPage(Host)
}

describe('signing out from the account menu', () => {
  afterEach(() => {
    logout.mockReset()
    logout.mockImplementation(() => Promise.resolve())
  })

  it('asks before unsaved input is lost, and signs out only when that is confirmed', async () => {
    await mountWithInput(() => true)

    await chooseSignOut()
    await replyToQuestion(false)
    expect(logout).not.toHaveBeenCalled()

    await chooseSignOut()
    expect(logout).not.toHaveBeenCalled()
    await replyToQuestion(true)
    expect(logout).toHaveBeenCalledWith({ beforeLeaving: allowDiscard })
  })

  it('signs out without a question when nothing is unsaved', async () => {
    await mountWithInput(() => false)
    await chooseSignOut()
    expect(currentQuestion()).toBeNull()
    expect(logout).toHaveBeenCalledTimes(1)
  })

  const worded: [string, Asks, string, string][] = [
    ['unsaved changes', (t) => changesQuestion(t, 'Front page'), 'changesNamed', 'Discard and sign out'],
    ['unsaved changes without a name', (t) => changesQuestion(t), 'changes', 'Discard and sign out'],
    ['unsaved file details', (t) => fileQuestion(t, 'harbour.png'), 'file', 'Discard and sign out'],
    ['unsaved input', (t) => inputQuestion(t), 'input', 'Discard and sign out'],
    ['a running upload', (t) => uploadQuestion(t), 'upload', 'Discard and sign out'],
    ['a running import upload', (t) => importUploadQuestion(t), 'importUpload', 'Sign out'],
    ['an export not downloaded', (t) => exportQuestion(t, { leaving: true }), 'export', 'Discard and sign out'],
    ['a running export', (t) => exportQuestion(t, { running: true, leaving: true }), 'export', 'Sign out'],
  ]
  const titles: Record<string, string> = {
    changesNamed: 'Discard changes to “Front page” and sign out?',
    changes: 'Discard unsaved changes and sign out?',
    file: 'Discard changes to “harbour.png” and sign out?',
    input: 'Discard your input and sign out?',
    upload: 'Stop the upload and sign out?',
    importUpload: 'Stop the upload and sign out?',
    export: 'Leave the export and sign out?',
  }

  it.each(worded)('words the question about %s as signing out', async (_what, asks, title, confirm) => {
    await mountWithInput(() => true, asks)
    await chooseSignOut()
    expect(await replyToQuestion(false)).toMatchObject({ title: titles[title], confirm })
  })

  it('keeps asking on the way out when the sign-out did not happen', async () => {
    await mountWithInput(() => true)
    await chooseSignOut()
    await replyToQuestion(true)
    expect(logout).toHaveBeenCalledTimes(1)

    expect(await leaveAndStay(useRouter())).toMatchObject({ title: 'Discard changes to “Front page”?' })
  })
})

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

  it('draws the chosen language with the mark of the menu, after its label', async () => {
    const wrapper = await openMenu()
    const chosen = document.body.querySelector('.admin-account__menu [role="menuitemradio"][aria-checked="true"]')
    expect(chosen?.classList.contains('ui-menu__item')).toBe(true)
    expect(chosen?.lastElementChild?.classList.contains('ui-menu__tick')).toBe(true)
    expect(chosen?.lastElementChild?.querySelector('svg')).not.toBeNull()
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
    const icons = [...document.body.querySelectorAll('.admin-account__menu .ui-menu__item [data-icon]')].map((icon) =>
      icon.getAttribute('data-icon'),
    )
    expect(icons).toContain('lock')
    expect(icons.filter((icon) => icon === 'settings')).toHaveLength(1)
    wrapper.unmount()
  })

  it('opens below the trigger, aligned to its end', async () => {
    const wrapper = await openMenu()
    const menu = document.body.querySelector('.admin-account__menu')
    expect(menu?.getAttribute('data-side')).toBe('bottom')
    expect(menu?.getAttribute('data-align')).toBe('end')
    wrapper.unmount()
  })

  it('names the trigger after the user and shows only the avatar', async () => {
    const wrapper = await mountSuspended(AdminAccount, { attachTo: document.body })
    const trigger = wrapper.get('.admin-account__trigger')
    expect(trigger.get('.admin-account__sr').text()).toBe('Account: ada')
    expect(trigger.get('.admin-account__avatar').attributes('aria-hidden')).toBe('true')
    wrapper.unmount()
  })

  it('marks the chosen language with a check and its checked state, not by tint alone', async () => {
    const wrapper = await openMenu()
    const checked = [...document.body.querySelectorAll('.admin-account__menu [aria-checked="true"]')]
    expect(checked).toHaveLength(1)
    expect(checked[0]?.querySelector('.ui-menu__tick [data-icon="check"]')).not.toBeNull()
    wrapper.unmount()
  })
})
