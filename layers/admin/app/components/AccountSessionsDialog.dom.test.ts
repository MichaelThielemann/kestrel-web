import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { en } from '#kestrel-admin/i18n/en'
import { setResponseStatus } from 'h3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AdminSchema } from '#kestrel-admin/types/api'
import { useSchema } from '../composables/useSchema'
import AccountSessionsDialog from './AccountSessionsDialog.vue'

const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: [],
  capabilities: {
    listOwnSessions: { method: 'GET', path: '/me/sessions' },
    endOwnSession: { method: 'DELETE', path: '/me/sessions/:id' },
    endOtherSessions: { method: 'POST', path: '/me/sessions/end-others' },
  },
}

const allow = vi.hoisted(() => vi.fn())
vi.mock('../composables/useUnsavedGuard', async (original) => ({
  ...(await original<typeof import('../composables/useUnsavedGuard')>()),
  allowDiscard: allow,
}))

const NOW = Date.now()
const mine = { id: 'mine', createdAt: NOW - 3_600_000, lastSeenAt: NOW - 60_000, current: true }
const other = { id: 'other', createdAt: NOW - 7_200_000, lastSeenAt: null, current: false }

const q = (selector: string) => document.body.querySelector<HTMLElement>(selector)
const all = (selector: string) => [...document.body.querySelectorAll<HTMLElement>(selector)]

describe('AccountSessionsDialog', () => {
  const unregister: (() => void)[] = []
  let listing: unknown[] = []
  let listStatus = 200
  const calls: string[] = []
  const mounted: { unmount: () => void }[] = []
  const mountOpen = async () => {
    mounted.push(await mountSuspended(AccountSessionsDialog, { props: { open: true }, attachTo: document.body }))
  }

  beforeEach(async () => {
    calls.length = 0
    listStatus = 200
    listing = [mine, other]
    unregister.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregister.push(
      registerEndpoint('/api/me/sessions', {
        method: 'GET',
        handler: (event) => {
          setResponseStatus(event, listStatus)
          return listStatus === 200 ? listing : { error: 'boom', code: 'TRANSIENT', retryable: true }
        },
      }),
    )
    unregister.push(
      registerEndpoint('/api/me/sessions/other', {
        method: 'DELETE',
        handler: () => {
          calls.push('end other')
          listing = [mine]
          return { ok: true, current: false }
        },
      }),
    )
    unregister.push(
      registerEndpoint('/api/me/sessions/end-others', {
        method: 'POST',
        handler: () => {
          calls.push('end others')
          listing = [mine]
          return { ok: true, ended: 1 }
        },
      }),
    )
    await useSchema().load()
  })

  afterEach(() => {
    mounted.splice(0).forEach((w) => w.unmount())
    unregister.splice(0).forEach((u) => u())
    useSchema().clear()
  })

  it('lists the sessions with the current one marked and shows no id or token', async () => {
    await mountOpen()
    await vi.waitFor(() => expect(all('.sessions__item')).toHaveLength(2))
    expect(all('[data-test="session-current"]')).toHaveLength(1)
    expect(all('.sessions__item')[0]!.hasAttribute('data-current')).toBe(true)
    expect(q('.sessions__list')!.textContent).not.toContain('other')
    expect(all('.sessions__item')[1]!.querySelector('[data-test="session-unknown"]')).not.toBeNull()
    expect(all('.sessions__item')[0]!.querySelector('[data-test="session-unknown"]')).toBeNull()
  })

  it('asks before ending one session and ends it on confirm', async () => {
    await mountOpen()
    await vi.waitFor(() => expect(all('.sessions__item')).toHaveLength(2))
    all('.sessions__item')[1]!.querySelector<HTMLElement>('[data-test="session-end"]')!.click()
    await vi.waitFor(() => expect(q('[data-test="session-confirm"]')).not.toBeNull())
    expect(calls).toEqual([])
    q('[data-test="session-confirm"]')!.click()
    await vi.waitFor(() => expect(calls).toEqual(['end other']))
    await vi.waitFor(() => expect(all('.sessions__item')).toHaveLength(1))
    expect(q('[data-test="sessions-empty"]')).not.toBeNull()
    await vi.waitFor(() => expect(document.activeElement?.getAttribute('data-test')).toBe('session-end'), {
      timeout: 2000,
    })
  })

  it('opens on Close, not on the X, since its red button ends sessions', async () => {
    await mountOpen()

    await vi.waitFor(() => expect(document.activeElement?.textContent?.trim()).toBe(en['common.close']))
    expect(document.activeElement?.matches('[data-dialog-cancel]')).toBe(true)
  })

  it('asks before ending all other sessions', async () => {
    await mountOpen()
    await vi.waitFor(() => expect(all('.sessions__item')).toHaveLength(2))
    q('[data-test="sessions-end-others"]')!.click()
    await vi.waitFor(() => expect(q('[data-test="session-confirm"]')).not.toBeNull())
    expect(calls).toEqual([])
    q('[data-test="session-confirm"]')!.click()
    await vi.waitFor(() => expect(calls).toEqual(['end others']))
    await vi.waitFor(() => expect(document.activeElement?.getAttribute('data-test')).toBe('sessions-empty'), {
      timeout: 2000,
    })
  })

  it('warns before ending the current session and sends nothing until confirmed', async () => {
    await mountOpen()
    await vi.waitFor(() => expect(all('.sessions__item')).toHaveLength(2))
    all('.sessions__item')[0]!.querySelector<HTMLElement>('[data-test="session-end"]')!.click()
    await vi.waitFor(() => expect(q('[data-test="session-current-warning"]')).not.toBeNull())
    expect(calls).toEqual([])
    q('[data-test="session-cancel"]')!.click()
    await vi.waitFor(() => expect(q('[data-test="session-confirm"]')).toBeNull())
  })

  it('lets the page be left without a second question after ending the current session, not after ending another', async () => {
    unregister.push(
      registerEndpoint('/api/me/sessions/mine', {
        method: 'DELETE',
        handler: () => {
          calls.push('end mine')
          return { ok: true, current: true }
        },
      }),
    )
    const end = async (row: number, sent: string) => {
      all('.sessions__item')[row]!.querySelector<HTMLElement>('[data-test="session-end"]')!.click()
      await vi.waitFor(() => expect(q('[data-test="session-confirm"]')).not.toBeNull())
      q('[data-test="session-confirm"]')!.click()
      await vi.waitFor(() => expect(calls).toContain(sent))
    }
    await mountOpen()
    await vi.waitFor(() => expect(all('.sessions__item')).toHaveLength(2))

    await end(1, 'end other')
    await vi.waitFor(() => expect(all('.sessions__item')).toHaveLength(1))
    expect(allow).not.toHaveBeenCalled()

    await end(0, 'end mine')
    await vi.waitFor(() => expect(allow).toHaveBeenCalledOnce())
  })

  it('shows a load failure with a retry', async () => {
    listStatus = 500
    await mountOpen()
    await vi.waitFor(() => expect(q('[data-test="sessions-load-error"]')).not.toBeNull())
    listStatus = 200
    q('[data-test="sessions-load-error"] .ui-button--sm[data-test="sessions-retry"]')!.click()
    await vi.waitFor(() => expect(all('.sessions__item')).toHaveLength(2))
  })
})
