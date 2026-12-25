import { mockNuxtImport, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useAdminSearch } from './useAdminSearch'
import { useAuth } from './useAuth'
import { useToast } from './useToast'
import { TRANSFER_FILE_KEY, TRANSFER_IMPORT_KEY, useTransferTracker } from './useTransferTracker'

import { useAccountChange } from './useAccountChange'

const { reload } = vi.hoisted(() => ({ reload: vi.fn() }))
mockNuxtImport('reloadNuxtApp', () => reload)

const account = { id: 'u1' }
const unregister: (() => void)[] = []

function server() {
  const identity = () => ({ id: account.id, claims: { username: account.id, roles: ['admin'] } })
  unregister.push(registerEndpoint('/api/me', { method: 'GET', handler: identity }))
  unregister.push(registerEndpoint('/api/login', { method: 'POST', handler: () => ({ token: 't', identity: identity() }) }))
}

afterEach(() => {
  unregister.splice(0).forEach((stop) => stop())
  useAuth().reset()
  localStorage.clear()
  sessionStorage.clear()
  account.id = 'u1'
  reload.mockClear()
})

async function signIn(id: string) {
  account.id = id
  await useAuth().login(id, 'secret')
}

describe('a change of account', () => {
  it('lets each account follow only its own import', async () => {
    server()
    await signIn('u1')
    useTransferTracker().track('job-1')

    await signIn('u2')
    expect(useTransferTracker().id.value).toBeNull()
    expect(useTransferTracker().job.value).toBeNull()

    await signIn('u1')
    expect(useTransferTracker().id.value).toBe('job-1')
    expect(localStorage.getItem(`${TRANSFER_IMPORT_KEY}:u1`)).toBe('job-1')
  })

  it('keeps the name of the file of an open upload for its account only, and no longer than the upload', async () => {
    server()
    await signIn('u1')
    const file = { name: 'site.zip', sha256: 'a'.repeat(64) }
    useTransferTracker().track('job-1', file)

    await signIn('u2')
    expect(useTransferTracker().file.value).toBeNull()
    localStorage.setItem(`${TRANSFER_FILE_KEY}:u3`, '{"name":7}')
    localStorage.setItem(`${TRANSFER_IMPORT_KEY}:u3`, 'job-3')
    await signIn('u3')
    expect([useTransferTracker().id.value, useTransferTracker().file.value]).toEqual(['job-3', null])

    await signIn('u1')
    expect(useTransferTracker().file.value).toEqual(file)
    useTransferTracker().track(null)
    expect([useTransferTracker().file.value, localStorage.getItem(`${TRANSFER_FILE_KEY}:u1`)]).toEqual([null, null])
  })

  it('removes toasts, closes the search and empties the dead-letter count', async () => {
    server()
    await signIn('u1')
    useToast().warningWithAction('moved', { label: 'Undo', run: () => {} }, 0)
    useAdminSearch().show()
    useState<number>('kestrel-admin-dead-letter-count', () => 0).value = 3

    useAuth().reset()

    expect(useToast().items).toEqual([])
    expect(useAdminSearch().open.value).toBe(false)
    expect(useState<number>('kestrel-admin-dead-letter-count').value).toBe(0)
  })

  it('asks to load the page again, without taking on the new account, when the session belongs to another one', async () => {
    server()
    await signIn('u1')
    const auth = useAuth()
    account.id = 'u2'

    await auth.checkSession()

    expect(reload).not.toHaveBeenCalled()
    expect(useAccountChange().pending.value).toMatchObject({ name: 'u2', open: true })
    expect(auth.identity.value?.id).toBe('u1')
  })
})
