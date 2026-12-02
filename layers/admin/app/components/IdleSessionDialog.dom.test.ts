import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h, ref } from 'vue'
import { en } from '#kestrel-admin/i18n/en'
import { useUnsavedGuard } from '../composables/useUnsavedGuard'
import IdleSessionDialog from './IdleSessionDialog.vue'

const { idle, auth } = vi.hoisted(() => ({
  idle: {
    state: 'warning',
    open: true,
    extend: vi.fn(() => Promise.resolve()),
    dismiss: vi.fn(),
  },
  auth: { logout: vi.fn(() => Promise.resolve()) },
}))

mockNuxtImport('useIdleSession', () => () => ({
  state: computed(() => idle.state),
  noticeOpen: computed(() => idle.open),
  secondsLeft: ref(95),
  idleTimeoutSeconds: ref(900),
  extend: idle.extend,
  dismiss: idle.dismiss,
}))

mockNuxtImport('useAuth', () => () => ({ logout: auth.logout }))

function button(name: string): HTMLButtonElement {
  const found = [...document.body.querySelectorAll<HTMLButtonElement>('.ui-dialog__footer button')].find((b) => b.textContent?.trim() === name)
  if (!found) throw new Error(`no button ${name}`)
  return found
}

async function mountDialog(options: { dirty?: boolean } = {}) {
  const Host = defineComponent({
    setup() {
      if (options.dirty) useUnsavedGuard(() => true, () => 'Discard?')
      return () => h(IdleSessionDialog)
    },
  })
  const wrapper = await mountSuspended(Host, { attachTo: document.body })
  await vi.waitFor(() => expect(document.body.querySelector('.idle-session')).not.toBeNull())
  return wrapper
}

describe('IdleSessionDialog', () => {
  afterEach(() => {
    idle.state = 'warning'
    idle.open = true
    vi.clearAllMocks()
    vi.restoreAllMocks()
  })

  it('warns with the limit, a countdown and the two choices, the extension focused', async () => {
    const wrapper = await mountDialog()
    const body = document.body.querySelector('.idle-session')
    expect(body?.textContent).toContain(en['session.idle.text'].replace('{minutes}', '15'))
    expect(document.body.querySelector('.idle-session__countdown')?.textContent).toBe('1:35')
    expect(document.body.querySelector('.ui-dialog__title')?.textContent).toBe(en['session.idle.title'])
    await vi.waitFor(() => expect(document.activeElement).toBe(button(en['session.idle.extend'])))
    button(en['session.idle.extend']).click()
    expect(idle.extend).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('signs out at once when nothing is unsaved', async () => {
    const confirm = vi.spyOn(window, 'confirm')
    const wrapper = await mountDialog()
    button(en['session.idle.signOut']).click()
    await vi.waitFor(() => expect(auth.logout).toHaveBeenCalledTimes(1))
    expect(confirm).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('asks before signing out over unsaved changes and stays when the answer is no', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const wrapper = await mountDialog({ dirty: true })
    button(en['session.idle.signOut']).click()
    expect(confirm).toHaveBeenCalledWith(en['session.idle.discardConfirm'])
    expect(auth.logout).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('tells an ended session apart, keeps the input and links to signing in in a new tab', async () => {
    idle.state = 'expired'
    const wrapper = await mountDialog()
    expect(document.body.querySelector('.ui-dialog__title')?.textContent).toBe(en['session.idle.expiredTitle'])
    expect(document.body.querySelector('.idle-session')?.textContent).toContain(en['session.idle.expiredText'].replace('{minutes}', '15'))
    const link = document.body.querySelector<HTMLAnchorElement>('.idle-session__link')
    expect(link?.getAttribute('href')).toBe('/admin/login')
    expect(link?.getAttribute('target')).toBe('_blank')
    button(en['common.close']).click()
    expect(idle.dismiss).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })
})
