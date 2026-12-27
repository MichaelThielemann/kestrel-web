import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { ACCOUNT_HEADER, OTHER_ACCOUNT_REASON } from '@michaelthielemann/kestrel-contracts/helpers/session-headers'
import { getRequestHeader, setResponseStatus, type H3Event } from 'h3'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { apiErrorCode, toApiError } from '#kestrel-core/app/utils/api-error'
import { plainText } from '../utils/display-text'
import { holdAccount, suspectAccount } from '../utils/account-state'
import { useAccountChange } from './useAccountChange'
import { useAdminApi } from './useAdminApi'
import { useAuth } from './useAuth'
import { useSchema } from './useSchema'
import { useToast } from './useToast'
import { toastFailure } from '../actions/steps/notify'
import { useUploadTransport } from './useUploadTransport'

const { reload, navigate } = vi.hoisted(() => ({ reload: vi.fn(), navigate: vi.fn() }))
mockNuxtImport('reloadNuxtApp', () => reload)
mockNuxtImport('navigateTo', () => navigate)

const server = {
  account: 'u1',
  seen: [] as [string, string | undefined][],
  logouts: 0,
  refuse: 0,
  me: 200,
  onMe: undefined as (() => void) | undefined,
}
const unregister: (() => void)[] = []
const stops: (() => void)[] = []

function answered<T>(event: H3Event, name: string, body: () => T) {
  const sent = getRequestHeader(event, ACCOUNT_HEADER)
  server.seen.push([name, sent])
  if (name === 'me') {
    server.onMe?.()
    if (server.me !== 200) {
      setResponseStatus(event, server.me)
      return { error: 'no answer', code: 'TRANSIENT', retryable: false }
    }
  }
  const refused = name !== 'me' && name !== 'login' && server.refuse > 0
  if (refused) server.refuse--
  if (refused || (sent !== undefined && decodeURIComponent(sent) !== server.account)) {
    setResponseStatus(event, 409)
    return { error: 'another account', code: 'CONFLICT', retryable: false, details: { reason: OTHER_ACCOUNT_REASON } }
  }
  return body()
}

function serve() {
  const identity = () => ({ id: server.account, claims: { username: server.account, roles: ['admin'] } })
  const on = (path: string, method: 'GET' | 'POST', name: string, body: () => unknown) =>
    unregister.push(registerEndpoint(path, { method, handler: (event) => answered(event, name, body) }))
  on('/api/me', 'GET', 'me', identity)
  on('/api/login', 'POST', 'login', () => ({ token: 't', identity: identity() }))
  on('/api/logout', 'POST', 'logout', () => ({ n: ++server.logouts }))
  on('/api/admin/schema', 'GET', 'schema', () => ({
    locales: { all: ['en'], primary: 'en', prefixPrimary: false },
    collections: [],
    features: [],
    capabilities: {},
  }))
  on('/api/things', 'GET', 'read', () => [])
  on('/api/things', 'POST', 'write', () => ({}))
}

class FakeXhr {
  static headers: Record<string, string>[] = []
  status = 0
  statusText = ''
  responseText = ''
  responseURL = ''
  upload = {}
  onload: (() => void) | null = null
  private headers: Record<string, string> = {}
  open() {}
  setRequestHeader(name: string, value: string) {
    this.headers[name.toLowerCase()] = value
  }
  getResponseHeader() {
    return null
  }
  send() {
    FakeXhr.headers.push(this.headers)
    const refused = decodeURIComponent(this.headers[ACCOUNT_HEADER] ?? server.account) !== server.account
    this.status = refused ? 409 : 201
    this.responseText = JSON.stringify(
      refused
        ? { error: 'another account', code: 'CONFLICT', retryable: false, details: { reason: OTHER_ACCOUNT_REASON } }
        : { id: 'f' },
    )
    queueMicrotask(() => this.onload?.())
  }
}

afterEach(() => {
  unregister.splice(0).forEach((stop) => stop())
  stops.splice(0).forEach((stop) => stop())
  useAuth().reset()
  localStorage.clear()
  sessionStorage.clear()
  vi.unstubAllGlobals()
  Object.assign(server, { account: 'u1', seen: [], logouts: 0, refuse: 0, me: 200, onMe: undefined })
  FakeXhr.headers = []
  navigate.mockClear()
})

async function page(account = 'u1') {
  serve()
  vi.stubGlobal('XMLHttpRequest', FakeXhr)
  let api!: ReturnType<typeof useAdminApi>
  let upload!: ReturnType<typeof useUploadTransport>
  const host = await mountSuspended(
    defineComponent({
      setup: () => {
        api = useAdminApi()
        upload = useUploadTransport()
        return () => h('div')
      },
    }),
  )
  stops.push(() => host.unmount())
  server.account = account
  await useAuth().login(account, 'secret')
  server.seen = []
  return {
    read: () => api({ method: 'GET', path: '/things' }),
    poll: () => api({ method: 'GET', path: '/things' }, { background: true }),
    write: () => api({ method: 'POST', path: '/things' }, { body: {} }),
    upload: () => upload({ method: 'POST', path: '/things' }, new FormData()),
  }
}

const codeOf = (run: Promise<unknown>) =>
  run.then(
    () => 'sent',
    (e: unknown) => apiErrorCode(e),
  )
const sentFor = (name: string) => server.seen.filter(([sent]) => sent === name).map(([, header]) => header)

describe('the account a request is sent for', () => {
  it('goes with every request of the signed-in page', async () => {
    const { read, poll, write, upload } = await page()

    await read()
    await poll()
    await write()
    await upload()
    await useSchema().load()
    await useAuth().logout()

    expect([...sentFor('read'), ...sentFor('write'), ...sentFor('schema'), ...sentFor('logout')]).toEqual([
      'u1',
      'u1',
      'u1',
      'u1',
      'u1',
    ])
    expect(FakeXhr.headers[0]?.[ACCOUNT_HEADER]).toBe('u1')
  })

  it('is percent-encoded', async () => {
    const { read } = await page('Łukasz ')

    await read()

    expect(sentFor('read')).toEqual(['%C5%81ukasz%20'])
  })

  it('is not named before sign-in nor when the page asks who is signed in', async () => {
    const { read } = await page()
    await useAuth().checkSession()
    useAuth().reset()
    await read()
    await useAuth().login('u1', 'secret')

    expect([...sentFor('me'), ...sentFor('read'), ...sentFor('login')]).toEqual([undefined, undefined, undefined])
  })

  it('follows a sign-in as another account in the same page, and stays after one as the same account', async () => {
    const { read } = await page()
    await useAuth().login('u1', 'secret')
    await read()
    useAuth().reset()
    server.account = 'u2'
    await useAuth().login('u2', 'secret')
    await read()

    expect(sentFor('read')).toEqual(['u1', 'u2'])
  })
})

describe("a request the server refuses because the session is another account's", () => {
  it.each(['read', 'write', 'upload', 'poll'] as const)(
    'opens the dialog of another account for a %s',
    async (kind) => {
      const requests = await page()
      server.account = 'u2'

      await expect(codeOf(requests[kind]())).resolves.toBe('ACCOUNT_CHANGED')

      expect(useAccountChange().pending.value).toMatchObject({ name: 'u2', open: true })
    },
  )

  it('raises no toast', async () => {
    const { write } = await page()
    server.account = 'u2'

    const error = await write().catch(toApiError)
    toastFailure({ t: (key) => key, toast: useToast() }, plainText('Could not save.'), toApiError(error))

    expect(useToast().items).toEqual([])
  })

  it('holds background requests back afterwards, until the account returns', async () => {
    const { poll, read } = await page()
    server.account = 'u2'
    await codeOf(read())
    useAccountChange().dismiss()
    server.seen = []

    await expect(codeOf(poll())).resolves.toBe('ACCOUNT_CHANGED')
    expect(sentFor('read')).toEqual([])
    expect(useAccountChange().pending.value?.open).toBe(false)

    server.account = 'u1'
    await useAuth().checkSession()
    await poll()
    expect(sentFor('read')).toEqual(['u1'])
  })

  it('runs what belongs before leaving once the sign-out is answered, and not when it is refused', async () => {
    await page()
    server.account = 'u1'
    const beforeLeaving = vi.fn(() => expect([server.logouts, navigate.mock.calls.length]).toEqual([1, 0]))

    await useAuth().logout({ beforeLeaving })

    expect(beforeLeaving).toHaveBeenCalledOnce()
    expect(navigate).toHaveBeenCalledOnce()
  })

  it('keeps the page signed in when the sign-out is refused', async () => {
    await page()
    server.account = 'u2'
    const beforeLeaving = vi.fn()

    await useAuth().logout({ beforeLeaving })
    expect(beforeLeaving).not.toHaveBeenCalled()
    await flushPromises()

    expect(server.logouts).toBe(0)
    expect(navigate).not.toHaveBeenCalled()
    expect(useAuth().identity.value?.id).toBe('u1')
    expect(useAccountChange().pending.value?.open).toBe(true)
  })

  it('is told apart from a version conflict', async () => {
    const { write } = await page()
    server.account = 'u2'

    const error = toApiError(await write().catch((e: unknown) => e))

    expect([error.status, error.code, error.details?.reason]).toEqual([400, 'ACCOUNT_CHANGED', undefined])
  })
})

describe('a refusal that no other account explains', () => {
  it('sends the request once more when the server then confirms the account of the page', async () => {
    const { write } = await page()
    server.refuse = 1

    await expect(write()).resolves.toEqual({})

    expect(sentFor('write')).toEqual(['u1', 'u1'])
    expect(useAccountChange().pending.value).toBeNull()
  })

  it('says so, without a dialog, when the request is refused again', async () => {
    const { write } = await page()
    server.refuse = 2

    const error = toApiError(await write().catch((e: unknown) => e))
    toastFailure({ t: (key) => key, toast: useToast() }, 'Could not save.', error)

    expect(error.code).toBe('ACCOUNT_REFUSED')
    expect(useToast().items).toHaveLength(1)
    expect(sentFor('write')).toEqual(['u1', 'u1'])
    expect(useAccountChange().pending.value).toBeNull()
  })

  it('reports the change of account when it happens between the confirmation and the second send', async () => {
    const { write } = await page()
    server.refuse = 1
    server.onMe = () => {
      server.onMe = () => undefined
      queueMicrotask(() => {
        server.account = 'u2'
      })
    }

    await expect(codeOf(write())).resolves.toBe('ACCOUNT_CHANGED')
    expect(useAccountChange().pending.value).not.toBeNull()
  })

  it('says that the browser was signed out when the server knows no session', async () => {
    const { write } = await page()
    server.refuse = 1
    server.me = 401

    await expect(codeOf(write())).resolves.toBe('SIGNED_OUT')
    expect(sentFor('write')).toEqual(['u1'])
  })

  it('keeps the page signed in when the sign-out is refused and the server does not say who is signed in', async () => {
    await page()
    server.refuse = 1
    server.me = 503

    await useAuth().logout()
    await flushPromises()

    expect(server.logouts).toBe(0)
    expect(navigate).not.toHaveBeenCalled()
    expect(useAuth().identity.value?.id).toBe('u1')
    expect(useToast().items).toHaveLength(1)
  })
})

describe('a request that waited while the page changed its account', () => {
  it('is not sent', async () => {
    const { write } = await page()
    server.onMe = () => {
      server.account = 'u2'
      holdAccount('u2', 'u2')
    }
    suspectAccount()

    await expect(codeOf(write())).resolves.toBe('ACCOUNT_STALE')

    expect(sentFor('write')).toEqual([])
  })
})
