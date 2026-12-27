import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { setResponseStatus } from 'h3'
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { apiErrorCode, toApiError } from '#kestrel-core/app/utils/api-error'
import { beforeAccountLeave } from '../utils/account-state'
import { useAccountChange } from './useAccountChange'
import { useAccountWatch } from './useAccountWatch'
import { useAdminApi } from './useAdminApi'
import { useAuth } from './useAuth'
import { useUploadTransport } from './useUploadTransport'

const { reload } = vi.hoisted(() => ({ reload: vi.fn() }))
mockNuxtImport('reloadNuxtApp', () => reload)

const server = { account: 'u1', meStatus: 200, writes: 0 }
const onMe: { run: (() => void) | null } = { run: null }
const unregister: (() => void)[] = []
const stops: (() => void)[] = []

function serve() {
  const identity = () => ({ id: server.account, claims: { username: server.account, roles: ['admin'] } })
  unregister.push(
    registerEndpoint('/api/me', {
      method: 'GET',
      handler: (event) => {
        onMe.run?.()
        if (server.meStatus === 200) return identity()
        setResponseStatus(event, server.meStatus)
        return { error: 'down', code: 'INTERNAL', retryable: false }
      },
    }),
  )
  unregister.push(
    registerEndpoint('/api/login', { method: 'POST', handler: () => ({ token: 't', identity: identity() }) }),
  )
  unregister.push(registerEndpoint('/api/things', { method: 'POST', handler: () => ({ n: ++server.writes }) }))
}

afterEach(() => {
  unregister.splice(0).forEach((stop) => stop())
  stops.splice(0).forEach((stop) => stop())
  useAuth().reset()
  localStorage.clear()
  sessionStorage.clear()
  vi.restoreAllMocks()
  Object.assign(server, { account: 'u1', meStatus: 200, writes: 0 })
  reload.mockClear()
  onMe.run = null
})

async function signedIn(watching = false) {
  serve()
  await useAuth().login('u1', 'secret')
  let api!: ReturnType<typeof useAdminApi>
  let upload!: ReturnType<typeof useUploadTransport>
  const host = await mountSuspended(
    defineComponent({
      setup: () => {
        api = useAdminApi()
        upload = useUploadTransport()
        if (watching) useAccountWatch()
        return () => h('div')
      },
    }),
  )
  stops.push(() => host.unmount())
  return {
    write: () => api({ method: 'POST', path: '/things' }, { body: {} }),
    upload: () => upload({ method: 'POST', path: '/things' }, new FormData()),
    background: () => api({ method: 'POST', path: '/things' }, { body: {}, background: true }),
    quiet: () => api({ method: 'POST', path: '/things' }, { body: {}, quiet: true }),
  }
}

function otherTabSignsIn(id: string) {
  server.account = id
  localStorage.setItem('kestrel-admin-account:/', id)
}

const codeOf = (run: Promise<unknown>) =>
  run.then(
    () => 'sent',
    (e: unknown) => apiErrorCode(e),
  )

describe('a write while another account is signed in', () => {
  it('is sent while the same account is signed in', async () => {
    const { write } = await signedIn()
    await expect(codeOf(write())).resolves.toBe('sent')
    expect(server.writes).toBe(1)
  })

  it('is refused without being sent, for requests and for uploads', async () => {
    const { write, upload } = await signedIn()
    otherTabSignsIn('u2')

    await expect(codeOf(write())).resolves.toBe('ACCOUNT_CHANGED')
    await expect(codeOf(upload())).resolves.toBe('ACCOUNT_CHANGED')
    expect(server.writes).toBe(0)
  })

  it('is refused after a sign-out in another tab', async () => {
    const { write } = await signedIn()
    server.meStatus = 401
    localStorage.setItem('kestrel-admin-account:/', '')

    await expect(codeOf(write())).resolves.toBe('SIGNED_OUT')
    expect(server.writes).toBe(0)
  })

  it('asks the server when the browser keeps no storage, and refuses without an answer', async () => {
    const { write } = await signedIn()
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied')
    })

    await expect(codeOf(write())).resolves.toBe('sent')
    server.meStatus = 500
    await expect(codeOf(write())).resolves.toBe('ACCOUNT_UNCHECKED')
    server.meStatus = 200
    server.account = 'u2'
    await expect(codeOf(write())).resolves.toBe('ACCOUNT_CHANGED')
    expect(server.writes).toBe(1)
  })
})

describe('who is asked', () => {
  it('lets the server decide when the stored account is out of date', async () => {
    const { write } = await signedIn()
    localStorage.setItem('kestrel-admin-account:/', 'u2')

    await expect(codeOf(write())).resolves.toBe('sent')
    expect(server.writes).toBe(1)
  })

  it('lets the server decide when a sign-out is stored and the session is still this account', async () => {
    const { write } = await signedIn()
    localStorage.setItem('kestrel-admin-account:/', '')
    server.meStatus = 200

    await expect(codeOf(write())).resolves.toBe('sent')
  })

  it('does not put a late answer over a sign-in another tab has stored meanwhile', async () => {
    const { write } = await signedIn()
    vi.spyOn(Storage.prototype, 'getItem').mockImplementationOnce(() => 'u9')
    onMe.run = () => otherTabSignsIn('u2')

    await expect(codeOf(write())).resolves.toBe('ACCOUNT_CHANGED')
    expect(localStorage.getItem('kestrel-admin-account:/')).toBe('u2')
    expect(server.writes).toBe(0)
  })

  it('asks again when the window gets the focus', async () => {
    await signedIn(true)
    server.account = 'u2'
    window.dispatchEvent(new Event('focus'))

    await vi.waitFor(() => expect(useAccountChange().pending.value?.name).toBe('u2'), { timeout: 2000 })
  })
})

describe('the change of account', () => {
  it('asks the person even when nothing is unsaved, and never loads the page by itself', async () => {
    const { write } = await signedIn()
    otherTabSignsIn('u2')

    await codeOf(write())
    await flushPromises()

    expect(reload).not.toHaveBeenCalled()
    expect(useAccountChange().pending.value).toMatchObject({ name: 'u2', previous: 'u1', open: true, items: [] })
  })

  it('collects again whenever the dialog opens', async () => {
    const { write } = await signedIn()
    let typed = 'first'
    stops.push(beforeAccountLeave(() => Promise.resolve([{ kind: 'lost', what: 'photo.jpg', text: typed }])))
    otherTabSignsIn('u2')

    await codeOf(write())
    const change = useAccountChange()
    change.dismiss()
    typed = 'second'
    await expect(codeOf(write())).resolves.toBe('ACCOUNT_CHANGED')

    expect(change.pending.value).toMatchObject({ open: true, items: [{ text: 'second' }] })
    await change.reload()
    expect(reload).toHaveBeenCalledOnce()
  })

  it('refuses a background request without opening the dialog again', async () => {
    const { write, background } = await signedIn()
    otherTabSignsIn('u2')

    await codeOf(write())
    const change = useAccountChange()
    change.dismiss()
    await expect(codeOf(background())).resolves.toBe('ACCOUNT_CHANGED')

    expect(change.pending.value?.open).toBe(false)
    expect(server.writes).toBe(0)
  })

  it('opens the dialog once for a change that a background request finds first', async () => {
    const { background } = await signedIn()
    otherTabSignsIn('u2')

    await expect(codeOf(background())).resolves.toBe('ACCOUNT_CHANGED')

    expect(useAccountChange().pending.value?.open).toBe(true)
  })
})

describe('a change nobody announced', () => {
  it('keeps the dialog closed for a request the page makes while somebody types', async () => {
    const { write, quiet } = await signedIn()
    otherTabSignsIn('u2')
    await codeOf(write())
    const change = useAccountChange()
    change.dismiss()

    await expect(codeOf(quiet())).resolves.toBe('ACCOUNT_CHANGED')

    expect(change.pending.value?.open).toBe(false)
    expect(server.writes).toBe(0)
  })

  it('holds a write back while it asks who is signed in after the window got the focus', async () => {
    const { write } = await signedIn(true)
    server.account = 'u2'

    window.dispatchEvent(new Event('focus'))

    await expect(codeOf(write())).resolves.toBe('ACCOUNT_CHANGED')
    expect(server.writes).toBe(0)
  })

  it('announces nothing when the account returns while the page collects what it holds', async () => {
    const { write } = await signedIn()
    let collected = () => {}
    stops.push(
      beforeAccountLeave(
        () =>
          new Promise((resolve) => {
            collected = () => resolve([])
          }),
      ),
    )
    otherTabSignsIn('u2')
    const refused = codeOf(write())
    await vi.waitFor(() => expect(collected.toString()).toContain('resolve'))

    otherTabSignsIn('u1')
    await codeOf(write())
    collected()
    await refused

    expect(useAccountChange().pending.value).toBeNull()
  })
})

describe('what a refused write says about unsaved input', () => {
  const messageOfRefusal = (run: Promise<unknown>) =>
    run.then(
      () => 'sent',
      (e: unknown) => toApiError(e).message,
    )

  it.each([
    ['a kept copy', [{ kind: 'kept' as const, what: 'Page' }], ['backup is kept'], ['discards']],
    ['input a reload loses', [{ kind: 'lost' as const, what: 'Folder' }], ['discards unsaved input'], ['kept']],
    [
      'both',
      [
        { kind: 'kept' as const, what: 'Page' },
        { kind: 'lost' as const, what: 'Folder' },
      ],
      ['backup is kept', 'discards unsaved input'],
      [],
    ],
    ['nothing unsaved', [], [], ['kept', 'discards']],
  ])('matches the dialog with %s', async (_, items, said, unsaid) => {
    const { write } = await signedIn()
    stops.push(beforeAccountLeave(() => Promise.resolve(items)))
    otherTabSignsIn('u2')

    const message = await messageOfRefusal(write())

    for (const part of said) expect(message).toContain(part)
    for (const part of unsaid) expect(message).not.toContain(part)
  })
})
