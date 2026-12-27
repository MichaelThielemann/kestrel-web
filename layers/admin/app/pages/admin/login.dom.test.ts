import { RouterView } from 'vue-router'
import { defineComponent, h, nextTick, ref } from 'vue'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { hasUnsavedChanges } from '../../composables/useUnsavedGuard'
import LoginPage from './login.vue'
import type { DisplayText } from '../../utils/display-text'
import { replyToQuestion } from '../../utils/__fixtures__/answer-question'
import { currentQuestion } from '../../composables/useConfirmQuestion'

const auth = vi.hoisted(() => ({
  login: vi.fn(),
  startSecondFactorSetup: vi.fn(),
  sessionError: { value: null as DisplayText | null },
}))
const navigation = vi.hoisted(() => vi.fn())

mockNuxtImport('navigateTo', () => navigation)
mockNuxtImport('useSchema', () => () => ({ load: () => Promise.resolve('ok' as const) }))

mockNuxtImport('useAuth', () => () => ({
  error: ref(auth.sessionError.value),
  checkSession: () => Promise.resolve(false),
  ensureSession: () => Promise.resolve(true),
  login: auth.login,
  startSecondFactorSetup: auth.startSecondFactorSetup,
}))

const refusal = (code: string) => ({ status: 401, data: { code } })
const setup = {
  secret: 'JBSWY3DPEHPK3PXP',
  uri: 'otpauth://totp/Example:author?secret=JBSWY3DPEHPK3PXP&issuer=Example',
}

async function settle() {
  for (let i = 0; i < 4; i++) await nextTick()
}

async function mountPage() {
  return mountSuspended(LoginPage, { attachTo: document.body, route: { path: '/admin/login' } })
}

async function mountRoutedPage() {
  return mountSuspended(defineComponent({ render: () => h(RouterView) }), {
    attachTo: document.body,
    route: '/admin/login',
  })
}

describe('the sign-in page whose session check failed', () => {
  afterEach(() => {
    auth.sessionError.value = null
  })

  it('shows what failed with its error id in a box, and offers to try again', async () => {
    auth.sessionError.value = {
      message: 'The session could not be checked.',
      technical: [{ text: 'Error ID a1b2c3d4e5f6', errorId: 'a1b2c3d4e5f6' }],
    }

    const wrapper = await mountPage()

    expect(wrapper.get('.ui-alert--error .ui-message-lines__message').text()).toBe('The session could not be checked.')
    expect(wrapper.get('.ui-alert--error .ui-message-lines__technical').text()).toContain('a1b2c3d4e5f6')
    expect(wrapper.get('.ui-alert--error .ui-alert__actions .ui-button--sm').text()).toBe('Retry')
    wrapper.unmount()
  })
})

describe('the sign-in page after an idle sign-out', () => {
  beforeEach(() => {
    auth.login.mockReset()
    navigation.mockReset()
  })

  function mountWith(query: Record<string, string>) {
    return mountSuspended(LoginPage, { attachTo: document.body, route: { path: '/admin/login', query } })
  }

  it('names the minutes of the idle limit above the form, and goes back to the page the editor was on after signing in', async () => {
    auth.login.mockResolvedValue({})
    const wrapper = await mountWith({ redirect: '/admin/pages/new', idle: '15' })
    expect(wrapper.get('.ui-alert').text()).toBe(
      'You were signed out after 15 minutes without activity. Sign in again to continue.',
    )
    expect(wrapper.get('.ui-alert--info').attributes('role')).toBe('status')

    await wrapper.get('form').trigger('submit')
    await settle()
    expect(navigation).toHaveBeenCalledWith('/admin/pages/new')
    wrapper.unmount()
  })

  it('reads one minute in the singular', async () => {
    const wrapper = await mountWith({ idle: '1' })
    expect(wrapper.get('.ui-alert').text()).toBe(
      'You were signed out after 1 minute without activity. Sign in again to continue.',
    )
    wrapper.unmount()
  })

  it.each<Record<string, string>>([{}, { idle: 'soon' }, { idle: '0' }, { idle: '99999' }])(
    'shows no note for the query %j',
    async (query) => {
      const wrapper = await mountWith(query)
      expect(wrapper.find('.ui-alert').exists()).toBe(false)
      wrapper.unmount()
    },
  )
})

describe('the sign-in page focus', () => {
  beforeEach(() => {
    auth.login.mockReset()
    auth.startSecondFactorSetup.mockReset()
  })

  it('moves to the heading of the code step after the credentials and back to the form on cancel', async () => {
    auth.login.mockRejectedValue(refusal('SECOND_FACTOR_REQUIRED'))
    const wrapper = await mountPage()

    await wrapper.get('form').trigger('submit')
    await settle()
    expect(wrapper.get('.login__title').text()).toBe('Enter your code')
    expect(document.activeElement).toBe(wrapper.get('.login__title').element)

    const cancel = wrapper.findAll('button').find((b) => b.text() === 'Cancel')
    await cancel?.trigger('click')
    await settle()
    expect(wrapper.get('.login__title').text()).toBe('Sign in')
    expect(document.activeElement).toBe(wrapper.get('.login__title').element)
    wrapper.unmount()
  })

  it('moves to the heading of the setup step, not into the code field', async () => {
    auth.login.mockRejectedValue(refusal('SECOND_FACTOR_SETUP_REQUIRED'))
    auth.startSecondFactorSetup.mockResolvedValue(setup)
    const wrapper = await mountPage()

    await wrapper.get('form').trigger('submit')
    await settle()
    expect(wrapper.get('.login__title').text()).toBe('Set up a second factor')
    expect(document.activeElement).toBe(wrapper.get('.login__title').element)
    wrapper.unmount()
  })

  it('moves to the heading of the enrollment step', async () => {
    auth.login.mockRejectedValue(refusal('SECOND_FACTOR_SETUP_REQUIRED'))
    auth.startSecondFactorSetup.mockRejectedValue(refusal('ENROLLMENT_CODE_REQUIRED'))
    const wrapper = await mountPage()

    await wrapper.get('form').trigger('submit')
    await settle()
    expect(wrapper.get('.login__title').text()).toBe('Enter your enrollment code')
    expect(document.activeElement).toBe(wrapper.get('.login__title').element)
    wrapper.unmount()
  })

  it('moves from the setup step to the heading of the recovery codes', async () => {
    auth.login.mockRejectedValueOnce(refusal('SECOND_FACTOR_SETUP_REQUIRED'))
    auth.login.mockResolvedValueOnce({ recoveryCodes: ['AAAAA-BBBBB', 'CCCCC-DDDDD'] })
    auth.startSecondFactorSetup.mockResolvedValue(setup)
    const wrapper = await mountPage()

    await wrapper.get('form').trigger('submit')
    await settle()
    await wrapper.get('form').trigger('submit')
    await settle()
    expect(wrapper.get('.login__title').text()).toBe('Keep your recovery codes')
    expect(document.activeElement).toBe(wrapper.get('.login__title').element)
    wrapper.unmount()
  })

  describe('leaving the recovery codes', () => {
    afterEach(() => vi.restoreAllMocks())

    async function showRecoveryCodes() {
      auth.login.mockRejectedValueOnce(refusal('SECOND_FACTOR_SETUP_REQUIRED'))
      auth.login.mockResolvedValueOnce({ recoveryCodes: ['AAAAA-BBBBB', 'CCCCC-DDDDD'] })
      auth.startSecondFactorSetup.mockResolvedValue(setup)
      const wrapper = await mountRoutedPage()
      await wrapper.get('form').trigger('submit')
      await settle()
      await wrapper.get('form').trigger('submit')
      await settle()
      return wrapper
    }

    it('asks before a navigation away and stays when the editor declines', async () => {
      const wrapper = await showRecoveryCodes()

      await wrapper.vm.$router.push('/elsewhere')
      expect((await replyToQuestion(false)).confirm).toBe('Leave without codes')
      await settle()

      expect(currentQuestion()).toBeNull()
      expect(wrapper.vm.$route.path).toBe('/admin/login')
      wrapper.unmount()
    })

    it('leaves for the address asked for once the question is confirmed', async () => {
      const wrapper = await showRecoveryCodes()

      await wrapper.vm.$router.push('/elsewhere')
      const reached = vi.fn()
      const stop = wrapper.vm.$router.afterEach((to, _from, failure) => {
        if (!failure) reached(to.path)
      })
      await replyToQuestion(true)

      await vi.waitFor(() => expect(reached).toHaveBeenCalledWith('/elsewhere'))
      stop()
      wrapper.unmount()
    })

    it('leaves without asking once the codes are confirmed as stored', async () => {
      const wrapper = await showRecoveryCodes()

      await wrapper.get('input[type="checkbox"], [role="checkbox"]').trigger('click')
      await wrapper.vm.$router.push('/elsewhere')
      await settle()

      expect(currentQuestion()).toBeNull()
      wrapper.unmount()
    })

    it('counts as unsaved work until the codes are confirmed as stored', async () => {
      const wrapper = await showRecoveryCodes()
      expect(hasUnsavedChanges()).toBe(true)

      await wrapper.get('input[type="checkbox"], [role="checkbox"]').trigger('click')

      expect(hasUnsavedChanges()).toBe(false)
      wrapper.unmount()
    })

    it('asks the browser before the page is closed', async () => {
      const wrapper = await showRecoveryCodes()
      const event = new Event('beforeunload', { cancelable: true })

      window.dispatchEvent(event)

      expect(event.defaultPrevented).toBe(true)
      wrapper.unmount()
    })
  })
})
