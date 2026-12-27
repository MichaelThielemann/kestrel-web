import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { setResponseStatus } from 'h3'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { nextTick } from 'vue'
import { useToast } from '../composables/useToast'
import type { AdminSchema, User } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import { useSchema } from '../composables/useSchema'
import { collectLeaveItems } from '../utils/account-state'
import UserResetFactorDialog from './UserResetFactorDialog.vue'
import { answerQuestion, currentQuestion } from '../composables/useConfirmQuestion'
import { replyToQuestion } from '../utils/__fixtures__/answer-question'
import { leaveAndStay, tabCloseWarns } from '../utils/__fixtures__/leave-page'
import { mountOnPage } from '../utils/__fixtures__/mount-on-page'

const bob: User = { id: 'u1', username: 'bob', roles: ['editor'], active: true, createdAt: 0, _changeable: true }

const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: [],
  capabilities: { resetSecondFactor: { method: 'DELETE', path: '/users/:id/second-factor' } },
}

function button(label: string): HTMLButtonElement {
  const found = [...document.body.querySelectorAll<HTMLButtonElement>('button')].find(
    (b) => b.textContent?.trim() === label,
  )
  if (!found) throw new Error(`expected a button "${label}"`)
  return found
}

describe('UserResetFactorDialog', () => {
  const unregisterAll: (() => void)[] = []
  let codes: string[] = []

  beforeEach(async () => {
    codes = ['AAAAA-BBBBB-CCCCC-DDDDD-EEEEE', 'FFFFF-GGGGG-HHHHH-IIIII-JJJJJ']
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(
      registerEndpoint('/api/users/u1/second-factor', {
        method: 'DELETE',
        handler: () => ({ ok: true, enrollmentCode: codes.shift() }),
      }),
    )
    await useSchema().load()
  })

  afterEach(() => {
    answerQuestion(false)
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useSchema().clear()
  })

  it('resets a set-up factor and shows the enrollment code once', async () => {
    const wrapper = await mountSuspended(UserResetFactorDialog, {
      props: { user: bob, enrolled: true },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    expect(document.body.textContent).toContain(en['users.resetSecondFactorTitle'].replace('{name}', 'bob'))
    expect(document.body.textContent).toContain(en['users.resetSecondFactorConfirm'].replace('{username}', 'bob'))
    button(en['users.resetSecondFactor']).click()
    await vi.waitFor(() =>
      expect(document.body.querySelector('.user-reset-factor__code')?.textContent).toBe(
        'AAAAA-BBBBB-CCCCC-DDDDD-EEEEE',
      ),
    )
    expect(wrapper.emitted('reset')).toHaveLength(1)

    await wrapper.setProps({ enrolled: false })
    expect(document.body.textContent).toContain(en['users.enrollmentCodeTitle'].replace('{name}', 'bob'))
    expect(document.body.textContent).not.toContain(en['users.issueEnrollmentCode'])
    expect(document.body.textContent).not.toContain('?')
  })

  it('offers the enrollment code to copy before the page is left for another account', async () => {
    const wrapper = await mountSuspended(UserResetFactorDialog, {
      props: { user: bob, enrolled: true },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    button(en['users.resetSecondFactor']).click()
    await vi.waitFor(() => expect(document.body.querySelector('.user-reset-factor__code')).not.toBeNull())

    await expect(collectLeaveItems()).resolves.toContainEqual(
      expect.objectContaining({ kind: 'lost', text: 'AAAAA-BBBBB-CCCCC-DDDDD-EEEEE' }),
    )
  })

  it('issues a new enrollment code to an account without a factor, in place of one that was lost', async () => {
    const wrapper = await mountSuspended(UserResetFactorDialog, {
      props: { user: bob, enrolled: false },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    expect(document.body.textContent).toContain(en['users.issueEnrollmentCodeTitle'].replace('{name}', 'bob'))
    expect(document.body.textContent).toContain(en['users.issueEnrollmentCodeConfirm'].replaceAll('{username}', 'bob'))
    expect(document.body.textContent).not.toContain(en['users.resetSecondFactorConfirm'].replace('{username}', 'bob'))
    button(en['users.issueEnrollmentCode']).click()
    await vi.waitFor(() =>
      expect(document.body.querySelector('.user-reset-factor__code')?.textContent).toBe(
        'AAAAA-BBBBB-CCCCC-DDDDD-EEEEE',
      ),
    )
    expect(wrapper.emitted('reset')).toHaveLength(1)
  })

  it("names the refusal to reset the caller's own factor in the admin language", async () => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(
      registerEndpoint('/api/users/u1/second-factor', {
        method: 'DELETE',
        handler: (event) => {
          setResponseStatus(event, 400)
          return {
            error: 'you cannot end your own sessions through a route that acts on another user',
            code: 'VALIDATION',
            step: 'authn.endSessions',
          }
        },
      }),
    )
    const wrapper = await mountSuspended(UserResetFactorDialog, {
      props: { user: bob, enrolled: true },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    button(en['users.resetSecondFactor']).click()
    await vi.waitFor(() =>
      expect(document.body.textContent).toContain(en['users.cannotResetOwnFactor'].replace(/\.$/, '')),
    )
    expect(document.body.textContent).not.toContain('you cannot end your own sessions')
    expect(wrapper.emitted('reset')).toBeUndefined()
  })

  describe('with the enrollment code on screen', () => {
    const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard')

    function stubClipboard(value: unknown) {
      Object.defineProperty(navigator, 'clipboard', { value, configurable: true })
    }

    function pressOutside() {
      const elsewhere = document.createElement('div')
      document.body.append(elsewhere)
      elsewhere.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerType: 'mouse' }))
      elsewhere.remove()
    }

    afterEach(() => {
      if (original) Object.defineProperty(navigator, 'clipboard', original)
      else Reflect.deleteProperty(navigator, 'clipboard')
      useToast().items.splice(0)
    })

    async function showCode() {
      const wrapper = await mountSuspended(UserResetFactorDialog, {
        props: { user: bob, enrolled: true },
        attachTo: document.body,
      })
      onTestFinished(() => wrapper.unmount())
      await new Promise((resolve) => setTimeout(resolve, 10))
      return wrapper
    }

    function escape() {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    }

    async function showCodeOnScreen() {
      const wrapper = await showCode()
      button(en['users.resetSecondFactor']).click()
      await vi.waitFor(() => expect(document.body.querySelector('.user-reset-factor__code')).not.toBeNull())
      return wrapper
    }

    function copyButton() {
      const found = document.body.querySelector<HTMLButtonElement>(
        `button[aria-label="${en['users.enrollmentCodeCopy']}"]`,
      )
      if (!found) throw new Error('expected the copy button')
      return found
    }

    async function expectQuestion(wrapper: Awaited<ReturnType<typeof showCode>>) {
      await vi.waitFor(() => expect(currentQuestion()).not.toBeNull())
      expect(currentQuestion()?.question).toMatchObject({
        title: en['ask.enrollmentCode.title'],
        confirm: en['ask.enrollmentCode.confirm'],
        keep: en['ask.enrollmentCode.keep'],
      })
      expect(wrapper.emitted('update:user')).toBeUndefined()
      expect(document.body.querySelector('.user-reset-factor__code')).not.toBeNull()
    }

    it('stays open on a press outside while the code is shown, and closes on one before it exists', async () => {
      const wrapper = await showCodeOnScreen()

      pressOutside()
      await nextTick()

      expect(wrapper.emitted('update:user')).toBeUndefined()
      expect(document.body.querySelector('.user-reset-factor__code')?.textContent).toBe('AAAAA-BBBBB-CCCCC-DDDDD-EEEEE')
    })

    it('closes on a press outside while the confirmation is still showing', async () => {
      const wrapper = await showCode()

      pressOutside()

      await vi.waitFor(() => expect(wrapper.emitted('update:user')).toEqual([[null]]))
    })

    it('closes on Escape while the confirmation is still showing', async () => {
      const wrapper = await showCode()

      escape()

      await vi.waitFor(() => expect(wrapper.emitted('update:user')).toEqual([[null]]))
    })

    it.each([
      ['Escape', () => escape()],
      ['the close button', () => document.body.querySelector<HTMLButtonElement>('[data-test="dialog-close"]')!.click()],
      ['Done', () => button(en['users.enrollmentCodeDone']).click()],
    ])(
      'asks instead of closing on %s while the code has not been copied, and stays with the code',
      async (_name, act) => {
        const wrapper = await showCodeOnScreen()

        act()

        await expectQuestion(wrapper)
        await replyToQuestion(false)
        expect(document.body.querySelector('.user-reset-factor__code')?.textContent).toBe(
          'AAAAA-BBBBB-CCCCC-DDDDD-EEEEE',
        )
        expect(wrapper.emitted('update:user')).toBeUndefined()
      },
    )

    it('closes once the loss is confirmed', async () => {
      const wrapper = await showCodeOnScreen()
      escape()
      await expectQuestion(wrapper)

      await replyToQuestion(true)

      await vi.waitFor(() => expect(wrapper.emitted('update:user')).toEqual([[null]]))
    })

    it('asks afresh for the next code after one was closed without being copied', async () => {
      const wrapper = await showCodeOnScreen()
      escape()
      await replyToQuestion(true)
      await vi.waitFor(() => expect(wrapper.emitted('update:user')).toEqual([[null]]))
      await wrapper.setProps({ user: null })
      await wrapper.setProps({ user: bob })
      await new Promise((resolve) => setTimeout(resolve, 10))
      button(en['users.resetSecondFactor']).click()
      await vi.waitFor(() =>
        expect(document.body.querySelector('.user-reset-factor__code')?.textContent).toBe(
          'FFFFF-GGGGG-HHHHH-IIIII-JJJJJ',
        ),
      )

      escape()

      await vi.waitFor(() => expect(currentQuestion()).not.toBeNull())
      expect(wrapper.emitted('update:user')).toEqual([[null]])
    })

    it.each([
      ['Escape', () => escape()],
      ['the close button', () => document.body.querySelector<HTMLButtonElement>('[data-test="dialog-close"]')!.click()],
      ['Done', () => button(en['users.enrollmentCodeDone']).click()],
    ])('closes directly on %s once the code has been copied', async (_name, act) => {
      stubClipboard({ writeText: vi.fn(() => Promise.resolve()) })
      const wrapper = await showCodeOnScreen()
      copyButton().click()
      await vi.waitFor(() =>
        expect(useToast().items.map((toast) => toast.message)).toContain(en['users.enrollmentCodeCopied']),
      )

      act()

      await vi.waitFor(() => expect(wrapper.emitted('update:user')).toEqual([[null]]))
      expect(currentQuestion()).toBeNull()
    })

    it('still warns after a copy that failed', async () => {
      stubClipboard({ writeText: () => Promise.reject(new Error('denied')) })
      const wrapper = await showCodeOnScreen()
      copyButton().click()
      await vi.waitFor(() =>
        expect(useToast().items.map((toast) => toast.message)).toContain(en['users.enrollmentCodeCopyFailed']),
      )

      escape()

      await expectQuestion(wrapper)
    })

    it('copies exactly the code and confirms it with a toast', async () => {
      const writeText = vi.fn(() => Promise.resolve())
      stubClipboard({ writeText })
      await showCode()
      button(en['users.resetSecondFactor']).click()
      await vi.waitFor(() => expect(document.body.querySelector('.user-reset-factor__code')).not.toBeNull())

      document.body.querySelector<HTMLButtonElement>(`button[aria-label="${en['users.enrollmentCodeCopy']}"]`)!.click()

      await vi.waitFor(() =>
        expect(useToast().items.map((toast) => toast.message)).toContain(en['users.enrollmentCodeCopied']),
      )
      expect(writeText).toHaveBeenCalledWith('AAAAA-BBBBB-CCCCC-DDDDD-EEEEE')
    })

    it('says so when the code could not be copied', async () => {
      stubClipboard({ writeText: () => Promise.reject(new Error('denied')) })
      await showCode()
      button(en['users.resetSecondFactor']).click()
      await vi.waitFor(() => expect(document.body.querySelector('.user-reset-factor__code')).not.toBeNull())

      document.body.querySelector<HTMLButtonElement>(`button[aria-label="${en['users.enrollmentCodeCopy']}"]`)!.click()

      await vi.waitFor(() =>
        expect(useToast().items.map((toast) => toast.message)).toContain(en['users.enrollmentCodeCopyFailed']),
      )
    })
  })
  it('shows a refusal of the server over account rights as a warning', async () => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(
      registerEndpoint('/api/users/u1/second-factor', {
        method: 'DELETE',
        handler: (event) => {
          setResponseStatus(event, 403)
          return {
            error: 'x',
            code: 'FORBIDDEN',
            retryable: false,
            step: 'mfa.reset',
            details: { reason: 'account-beyond-rights' },
          }
        },
      }),
    )
    const wrapper = await mountSuspended(UserResetFactorDialog, {
      props: { user: bob, enrolled: true },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    button(en['users.resetSecondFactor']).click()

    await vi.waitFor(() =>
      expect(document.body.querySelector('.ui-alert--warning')?.textContent).toContain(
        en['reason.authn.account-beyond-rights'],
      ),
    )
    expect(document.body.querySelector('.ui-alert--error')).toBeNull()
  })

  it('shows a refusal without a known cause as an error', async () => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(
      registerEndpoint('/api/users/u1/second-factor', {
        method: 'DELETE',
        handler: (event) => {
          setResponseStatus(event, 422)
          return { error: 'x', code: 'NOT_KNOWN_HERE', retryable: false }
        },
      }),
    )
    const wrapper = await mountSuspended(UserResetFactorDialog, {
      props: { user: bob, enrolled: true },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    button(en['users.resetSecondFactor']).click()

    await vi.waitFor(() =>
      expect(document.body.querySelector('.ui-alert--error')?.textContent).toContain(
        en['users.resetSecondFactorFailed'],
      ),
    )
  })
})

describe('UserResetFactorDialog and leaving', () => {
  const unregisterAll: (() => void)[] = []

  beforeEach(async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(
      registerEndpoint('/api/users/u1/second-factor', {
        method: 'DELETE',
        handler: () => ({ ok: true, enrollmentCode: 'AAAAA-BBBBB-CCCCC-DDDDD-EEEEE' }),
      }),
    )
    await useSchema().load()
  })

  afterEach(() => {
    answerQuestion(false)
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useSchema().clear()
    vi.unstubAllGlobals()
  })

  it('asks before a navigation loses a code that was not copied, and not once it was', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.resolve() }, configurable: true })
    onTestFinished(() => {
      Reflect.deleteProperty(navigator, 'clipboard')
    })
    const wrapper = await mountOnPage(UserResetFactorDialog, { user: bob, enrolled: true })
    expect(tabCloseWarns()).toBe(false)
    await vi.waitFor(() => expect(button(en['users.resetSecondFactor'])).toBeDefined())
    button(en['users.resetSecondFactor']).click()
    await vi.waitFor(() => expect(document.body.querySelector('.user-reset-factor__code')).not.toBeNull())

    expect(tabCloseWarns()).toBe(true)
    expect((await leaveAndStay(wrapper.vm.$router)).title).toBe(en['ask.enrollmentCode.title'])
    expect(document.body.querySelector('.user-reset-factor__code')).not.toBeNull()

    document.body.querySelector<HTMLButtonElement>(`[aria-label="${en['users.enrollmentCodeCopy']}"]`)!.click()
    await vi.waitFor(() => expect(tabCloseWarns()).toBe(false))
  })
})
