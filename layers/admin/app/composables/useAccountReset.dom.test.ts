import { mockNuxtImport, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BlockRow } from '../utils/block-tree'
import { CLIPBOARD_STORAGE_KEY } from '../utils/block-clipboard'
import { useAdminSearch } from './useAdminSearch'
import { useAuth } from './useAuth'
import { useBlockClipboard } from './useBlockClipboard'
import { useToast } from './useToast'
import { TRANSFER_IMPORT_KEY, useTransferTracker } from './useTransferTracker'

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

  it('empties the block clipboard, also the copy on the system clipboard', async () => {
    server()
    await signIn('u1')
    let system = ''
    vi.stubGlobal('navigator', { ...navigator, clipboard: { readText: () => Promise.resolve(system), writeText: (text: string) => { system = text; return Promise.resolve() } } })
    const block: BlockRow = { id: 'b1', type: 'text', props: { body: 'private' }, slots: {} }
    const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn() }
    const clipboard = useBlockClipboard({ blocks: ref([block]), paste: vi.fn() }, { t: (key) => key, toast })
    await clipboard.copy('b1')

    await signIn('u2')
    await clipboard.refresh()

    expect(localStorage.getItem(CLIPBOARD_STORAGE_KEY)).toBeNull()
    expect(clipboard.clipboardCount.value).toBe(0)
    vi.unstubAllGlobals()
  })

  it('loads the page again, without taking on the new account, when the session belongs to another one', async () => {
    server()
    await signIn('u1')
    useToast().success('saved', 0)
    const auth = useAuth()
    account.id = 'u2'

    await auth.checkSession()

    expect(reload).toHaveBeenCalledOnce()
    expect(auth.identity.value?.id).toBe('u1')
    expect(useToast().items).toEqual([])
  })
})
