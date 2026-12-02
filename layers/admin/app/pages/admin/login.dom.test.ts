import { RouterView } from 'vue-router'
import { defineComponent, h, nextTick, ref } from 'vue'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { hasUnsavedChanges } from '../../composables/useUnsavedGuard'
import LoginPage from './login.vue'

const auth = vi.hoisted(() => ({
  login: vi.fn(),
  startSecondFactorSetup: vi.fn(),
}))

mockNuxtImport('useAuth', () => () => ({
  error: ref(null),
  checkSession: () => Promise.resolve(false),
  ensureSession: () => Promise.resolve(true),
  login: auth.login,
  startSecondFactorSetup: auth.startSecondFactorSetup,
}))

const refusal = (code: string) => ({ status: 401, data: { code } })
const setup = { secret: 'JBSWY3DPEHPK3PXP', uri: 'otpauth://totp/Example:author?secret=JBSWY3DPEHPK3PXP&issuer=Example' }

async function settle() {
  for (let i = 0; i < 4; i++) await nextTick()
}

async function mountPage() {
  return mountSuspended(LoginPage, { attachTo: document.body, route: { path: '/admin/login' } })
}

async function mountRoutedPage() {
  return mountSuspended(defineComponent({ render: () => h(RouterView) }), { attachTo: document.body, route: '/admin/login' })
}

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
      const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false)
      const wrapper = await showRecoveryCodes()

      await wrapper.vm.$router.push('/elsewhere')
      await settle()

      expect(confirmSpy).toHaveBeenCalledTimes(1)
      expect(wrapper.vm.$route.path).toBe('/admin/login')
      wrapper.unmount()
    })

    it('leaves without asking once the codes are confirmed as stored', async () => {
      const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false)
      const wrapper = await showRecoveryCodes()

      await wrapper.get('input[type="checkbox"], [role="checkbox"]').trigger('click')
      await wrapper.vm.$router.push('/elsewhere')
      await settle()

      expect(confirmSpy).not.toHaveBeenCalled()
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
