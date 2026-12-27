import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h, ref } from 'vue'
import { en } from '#kestrel-admin/i18n/en'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import { useUnsavedGuard } from '../composables/useUnsavedGuard'
import IdleSessionDialog from './IdleSessionDialog.vue'

const allow = vi.hoisted(() => vi.fn())
vi.mock('../composables/useUnsavedGuard', async (original) => ({
  ...(await original<typeof import('../composables/useUnsavedGuard')>()),
  allowDiscard: allow,
}))

const { idle, auth } = await vi.hoisted(async () => {
  const { reactive } = await import('vue')
  return {
    idle: reactive({
      state: 'warning',
      open: true,
      failure: null as { error: unknown } | null,
      extend: vi.fn(() => Promise.resolve()),
      dismiss: vi.fn(),
    }),
    auth: { logout: vi.fn((_options?: { beforeLeaving?: () => void }) => Promise.resolve()) },
  }
})

mockNuxtImport('useIdleSession', () => () => ({
  state: computed(() => idle.state),
  noticeOpen: computed(() => idle.open),
  secondsLeft: ref(95),
  idleTimeoutSeconds: ref(900),
  extend: idle.extend,
  extendFailure: computed(() => idle.failure),
  dismiss: idle.dismiss,
}))

mockNuxtImport('useAuth', () => () => ({ logout: auth.logout }))

function button(name: string): HTMLButtonElement {
  const found = [...document.body.querySelectorAll<HTMLButtonElement>('.ui-dialog__footer button')].find(
    (b) => b.textContent?.trim() === name,
  )
  if (!found) throw new Error(`no button ${name}`)
  return found
}

async function mountDialog(options: { dirty?: boolean } = {}) {
  const Host = defineComponent({
    setup() {
      if (options.dirty)
        useUnsavedGuard(
          () => true,
          () => ({ title: 'Discard?', text: '', confirm: 'Discard' }),
        )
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
    idle.failure = null
    vi.clearAllMocks()
    vi.restoreAllMocks()
  })

  it('warns with the limit, a countdown and the two choices, the extension focused', async () => {
    const wrapper = await mountDialog()
    const body = document.body.querySelector('.idle-session')
    expect(body?.textContent).toContain(en['session.idle.text'].replace('{minutes}', '15'))
    expect(document.body.querySelector('.idle-session__countdown strong')?.textContent).toBe('1:35')
    expect(document.body.querySelector('.idle-session__countdown')?.getAttribute('aria-hidden')).toBe('true')
    expect(document.body.querySelector('.idle-session__sr')?.textContent).toBe(
      en['session.idle.remaining_other'].replace('{minutes}', '2'),
    )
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

  it('asks inside the dialog before signing out over unsaved changes, not in the browser, and keeps the countdown', async () => {
    const confirm = vi.spyOn(window, 'confirm')
    const wrapper = await mountDialog({ dirty: true })
    button(en['session.idle.signOut']).click()
    await vi.waitFor(() =>
      expect(document.body.querySelector('.ui-alert--warning')?.textContent).toContain(
        en['session.idle.discardConfirm'],
      ),
    )
    expect(confirm).not.toHaveBeenCalled()
    expect(auth.logout).not.toHaveBeenCalled()
    expect(document.body.querySelector('.idle-session__countdown strong')?.textContent).toBe('1:35')
    expect(button(en['session.idle.discardSignOut']).classList.contains('ui-button--danger-primary')).toBe(true)
    await vi.waitFor(() => expect(document.activeElement).toBe(button(en['session.idle.back'])))

    button(en['session.idle.back']).click()
    await vi.waitFor(() => expect(document.body.querySelector('.ui-alert--warning')).toBeNull())
    await vi.waitFor(() => expect(document.activeElement).toBe(button(en['session.idle.extend'])))
    expect(auth.logout).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('signs out once the discard is confirmed in the dialog', async () => {
    const wrapper = await mountDialog({ dirty: true })
    button(en['session.idle.signOut']).click()
    await vi.waitFor(() => expect(button(en['session.idle.discardSignOut'])).toBeDefined())
    button(en['session.idle.discardSignOut']).click()
    await vi.waitFor(() => expect(auth.logout).toHaveBeenCalledTimes(1))
    wrapper.unmount()
  })

  it('lets the page be left only once the sign-out is answered, so that a slow one is not asked about again', async () => {
    const wrapper = await mountDialog({ dirty: true })
    button(en['session.idle.signOut']).click()
    await vi.waitFor(() => expect(button(en['session.idle.discardSignOut'])).toBeDefined())
    button(en['session.idle.discardSignOut']).click()
    await vi.waitFor(() => expect(auth.logout).toHaveBeenCalledTimes(1))
    expect(allow).not.toHaveBeenCalled()

    auth.logout.mock.calls[0]?.[0]?.beforeLeaving?.()

    expect(allow).toHaveBeenCalledOnce()
    wrapper.unmount()
  })

  it('shows why extending failed above the buttons, with the error id, while the warning stays open', async () => {
    idle.failure = {
      error: new ApiError(503, 'unavailable', 'INTERNAL', false, undefined, undefined, undefined, {
        requestId: 'req-42',
        reached: true,
      }),
    }
    const wrapper = await mountDialog()
    const alert = document.body.querySelector('.idle-session .ui-alert--error')
    expect(alert?.getAttribute('role')).toBe('alert')
    expect(alert?.textContent).toContain('req-42')
    expect(document.body.querySelector('.idle-session__countdown')).not.toBeNull()
    expect(button(en['session.idle.extend']).disabled).toBe(false)
    wrapper.unmount()
  })

  it('names a failed extension without an error id when the answer had the wrong shape', async () => {
    idle.failure = { error: undefined }
    const wrapper = await mountDialog()
    expect(document.body.querySelector('.idle-session .ui-alert--error')?.textContent).toBe(
      `${en['session.idle.extendFailed']}Fix: ${en['session.idle.extendFailed.fix']}`,
    )
    wrapper.unmount()
  })

  it('does not announce the whole body as an alert, only the move to the ended view through a polite status', async () => {
    const wrapper = await mountDialog()
    expect(document.body.querySelector('.idle-session[role]')).toBeNull()
    const status = (): Element | null =>
      document.body.querySelector('.idle-session [role="status"][aria-live="polite"]')
    expect(status()?.textContent).toBe('')
    idle.state = 'expired'
    await vi.waitFor(() => expect(status()?.textContent).toBe(en['session.idle.expiredTitle']))
    wrapper.unmount()
  })

  it('draws signing out beside another action without a frame, and a way out on its own with one', async () => {
    const wrapper = await mountDialog()
    expect(button(en['session.idle.signOut']).classList.contains('ui-button--ghost')).toBe(true)
    idle.state = 'expired'
    await vi.waitFor(() => expect(button(en['common.close']).classList.contains('ui-button--secondary')).toBe(true))
    wrapper.unmount()
  })

  it('moves the focus to the sign-in link when the warning turns into the ended view', async () => {
    const wrapper = await mountDialog()
    await vi.waitFor(() => expect(document.activeElement).toBe(button(en['session.idle.extend'])))
    idle.state = 'expired'
    await vi.waitFor(() => expect(document.activeElement).toBe(document.body.querySelector('a.idle-session__sign-in')))
    wrapper.unmount()
  })

  it('tells an ended session apart, keeps the input and offers signing in in a new tab, focused first', async () => {
    idle.state = 'expired'
    const wrapper = await mountDialog()
    expect(document.body.querySelector('.ui-dialog__title')?.textContent).toBe(en['session.idle.expiredTitle'])
    expect(document.body.querySelector('.idle-session')?.textContent).toContain(
      en['session.idle.expiredText'].replace('{minutes}', '15'),
    )
    const link = document.body.querySelector<HTMLAnchorElement>('a.idle-session__sign-in')
    expect(link?.getAttribute('href')).toBe('/admin/login')
    expect(link?.getAttribute('target')).toBe('_blank')
    expect(link?.classList.contains('ui-button--primary')).toBe(true)
    await vi.waitFor(() => expect(document.activeElement).toBe(link))
    button(en['common.close']).click()
    expect(idle.dismiss).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })
})
