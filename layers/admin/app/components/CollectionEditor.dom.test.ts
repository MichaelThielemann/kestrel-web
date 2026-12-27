import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { readBody, setResponseStatus } from 'h3'
import { afterEach, beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest'
import { computed, isReadonly } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema, Document } from '#kestrel-admin/types/api'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import { interpolate } from '#kestrel-admin/composables/useT'
import { useAuth } from '#kestrel-admin/composables/useAuth'
import { useToast } from '#kestrel-admin/composables/useToast'
import { hasUnsavedChanges } from '#kestrel-admin/composables/useUnsavedGuard'
import type { EditorExpose } from '../utils/editor-expose'
import { draftKey, type DraftEntry } from '../utils/draft-store'
import { useAccountChange } from '../composables/useAccountChange'
import CollectionEditor from './CollectionEditor.vue'

const drafts = vi.hoisted(() => ({ entries: new Map<string, DraftEntry>() }))

vi.mock('../utils/draft-store', async (importOriginal) => {
  const original = await importOriginal<typeof import('../utils/draft-store')>()
  return {
    ...original,
    browserDraftStore: (): import('../utils/draft-store').DraftStore => ({
      get: (key) => Promise.resolve(drafts.entries.get(key)),
      put: (key, entry) => {
        drafts.entries.set(key, entry)
        return Promise.resolve()
      },
      remove: (key) => {
        drafts.entries.delete(key)
        return Promise.resolve()
      },
    }),
  }
})

const { schema, schemaCalls } = vi.hoisted(() => {
  const titleField: SerializedField = { type: 'text', required: true, unique: false, localized: true, label: 'Title' }
  const widgetsCollection: AdminSchema['collections'][number] = {
    name: 'widgets',
    mode: 'multi',
    translatable: true,
    routed: false,
    published: false,
    hasSlug: false,
    seo: false,
    status: false,
    layoutField: false,
    blocks: { enabled: false },
    editor: 'fields',
    nav: true,
    placement: 'rail',
    fields: { title: titleField },
    fieldLayout: [{ kind: 'row', fields: ['title'], tracks: [1] }],
    capabilities: {
      readAny: { method: 'GET', path: '/admin/widgets/:id' },
      create: { method: 'POST', path: '/widgets' },
      update: { method: 'PATCH', path: '/widgets/:id' },
    },
  }
  const readonlyWidgetsCollection: AdminSchema['collections'][number] = {
    ...widgetsCollection,
    name: 'readonlyWidgets',
    capabilities: { readAny: { method: 'GET', path: '/admin/readonlyWidgets/:id' } },
  }
  const rulesField: SerializedField = { type: 'json', required: false, unique: false, localized: false, label: 'Rules' }
  const redirectsCollection: AdminSchema['collections'][number] = {
    name: 'redirects',
    mode: 'single',
    translatable: false,
    routed: false,
    published: false,
    hasSlug: false,
    seo: false,
    status: false,
    layoutField: false,
    blocks: { enabled: false },
    editor: 'fields',
    nav: true,
    placement: 'rail',
    fields: { rules: rulesField },
    fieldLayout: [{ kind: 'row', fields: ['rules'], tracks: [1] }],
    capabilities: {
      get: { method: 'GET', path: '/redirects' },
      set: { method: 'PUT', path: '/redirects' },
    },
  }
  const readonlyRedirectsCollection: AdminSchema['collections'][number] = {
    ...redirectsCollection,
    name: 'readonlyRedirects',
    capabilities: { get: { method: 'GET', path: '/readonlyRedirects' } },
  }
  const codeField: SerializedField = {
    type: 'text',
    required: true,
    unique: false,
    localized: true,
    label: 'Code',
    condition: { field: 'title', is: 'shop' },
  }
  const gadgetsCollection: AdminSchema['collections'][number] = {
    ...widgetsCollection,
    name: 'gadgets',
    fields: { title: titleField, code: codeField },
    fieldLayout: [
      { kind: 'row', fields: ['title'], tracks: [1] },
      { kind: 'row', fields: ['code'], tracks: [1] },
    ],
    capabilities: {
      readAny: { method: 'GET', path: '/admin/gadgets/:id' },
      update: { method: 'PATCH', path: '/gadgets/:id' },
    },
  }
  const schema: AdminSchema = {
    locales: { all: ['en'], primary: 'en', prefixPrimary: false },
    collections: [
      widgetsCollection,
      readonlyWidgetsCollection,
      redirectsCollection,
      readonlyRedirectsCollection,
      gadgetsCollection,
    ],
    features: [],
    capabilities: {},
  }
  return { schema, schemaCalls: { load: 0, clear: 0 } }
})

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => {
    schemaCalls.load++
    return Promise.resolve('ok' as const)
  },
  clear: () => {
    schemaCalls.clear++
  },
}))

const { reload } = vi.hoisted(() => ({ reload: vi.fn() }))
mockNuxtImport('reloadNuxtApp', () => reload)

const mountedEditors: { unmount: () => void }[] = []

type EditorMountOptions = NonNullable<Parameters<typeof mountSuspended<typeof CollectionEditor>>[1]>

async function mountEditor(options: EditorMountOptions) {
  const wrapper = await mountSuspended(CollectionEditor, options)
  mountedEditors.push(wrapper)
  return wrapper
}

async function until(assertion: () => void): Promise<void> {
  for (;;) {
    try {
      assertion()
      return
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 0))
    }
  }
}

async function unmountEditors(): Promise<void> {
  mountedEditors.splice(0).forEach((wrapper) => wrapper.unmount())
  await flushPromises()
}

function baseRecord(): Document {
  return { id: 'w1', title: 'Old title', createdAt: 0, updatedAt: 0, _translations: { en: true } }
}

describe('CollectionEditor', () => {
  const unregisterAll: (() => void)[] = []

  afterEach(async () => {
    await unmountEditors()
    unregisterAll.splice(0).forEach((unregister) => unregister())
  })

  it('loads the record, saves only the dirty keys on submit, and shows the success toast', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/widgets/w1', { method: 'GET', handler: () => baseRecord() }))

    let receivedBody: Record<string, unknown> | null = null
    unregisterAll.push(
      registerEndpoint('/api/widgets/w1', {
        method: 'PATCH',
        handler: async (event) => {
          receivedBody = boundaryCast<Record<string, unknown>>(await readBody(event), 'json')
          return { ...baseRecord(), ...receivedBody }
        },
      }),
    )

    const toast = useToast()
    const toastCountBefore = toast.items.length

    const wrapper = await mountEditor({ props: { collection: 'widgets', id: 'w1' } })

    const input = wrapper.get('input')
    expect(input.element.value).toBe('Old title')

    await input.setValue('New title')
    await wrapper.get('form').trigger('submit')
    await until(() => expect(toast.items.length).toBe(toastCountBefore + 1))

    expect(receivedBody).toEqual({ locale: 'en', title: 'New title' })
    expect(toast.items.at(-1)).toMatchObject({ type: 'success', message: en['toast.saved'] })
  })

  it('raises no success toast for a save when the header shows the saved state', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/widgets/w1', { method: 'GET', handler: () => baseRecord() }))
    let saved = false
    unregisterAll.push(
      registerEndpoint('/api/widgets/w1', {
        method: 'PATCH',
        handler: async (event) => {
          saved = true
          return { ...baseRecord(), ...boundaryCast<Record<string, unknown>>(await readBody(event), 'json') }
        },
      }),
    )

    const toast = useToast()
    const successesBefore = toast.items.filter((item) => item.type === 'success').length
    const wrapper = await mountEditor({ props: { collection: 'widgets', id: 'w1', actions: false, statusShown: true } })

    await wrapper.get('input').setValue('New title')
    await wrapper.get('form').trigger('submit')
    await until(() => expect(saved).toBe(true))
    await new Promise((resolve) => setTimeout(resolve, 100))

    expect(toast.items.filter((item) => item.type === 'success')).toHaveLength(successesBefore)
  })

  it('shows a refused save in the form alone, without a toast, and saves once the field is filled', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/widgets/w1', { method: 'GET', handler: () => baseRecord() }))
    unregisterAll.push(
      registerEndpoint('/api/widgets/w1', {
        method: 'PATCH',
        handler: async (event) => ({
          ...baseRecord(),
          ...boundaryCast<Record<string, unknown>>(await readBody(event), 'json'),
        }),
      }),
    )

    const toast = useToast()
    const wrapper = await mountEditor({ props: { collection: 'widgets', id: 'w1' } })

    await wrapper.get('input').setValue('')
    await wrapper.get('form').trigger('submit')
    await until(() =>
      expect(wrapper.find('.editor__error .editor__error-text').text()).toMatch(
        new RegExp(`^${en['editor.notSaved']} ${en['gaps.emptyList_one']}\\s*Title`),
      ),
    )
    expect(wrapper.get('input').attributes('aria-invalid')).toBe('true')
    expect(toast.items.some((item) => item.type === 'error')).toBe(false)

    await wrapper.get('input').setValue('A title')
    await wrapper.get('form').trigger('submit')
    await until(() =>
      expect(toast.items.some((item) => item.type === 'success' && item.message === en['toast.saved'])).toBe(true),
    )
    expect(toast.items.some((item) => item.type === 'error')).toBe(false)
  })

  it('takes the failure toast of a save that failed without a field down once a later save succeeds', async () => {
    let fail = true
    unregisterAll.push(registerEndpoint('/api/admin/widgets/w1', { method: 'GET', handler: () => baseRecord() }))
    unregisterAll.push(
      registerEndpoint('/api/widgets/w1', {
        method: 'PATCH',
        handler: async (event) => {
          if (fail) {
            setResponseStatus(event, 500)
            return { error: 'Internal Server Error', code: 'INTERNAL' }
          }
          return { ...baseRecord(), ...boundaryCast<Record<string, unknown>>(await readBody(event), 'json') }
        },
      }),
    )

    const toast = useToast()
    const wrapper = await mountEditor({ props: { collection: 'widgets', id: 'w1' } })

    await wrapper.get('input').setValue('New title')
    await wrapper.get('form').trigger('submit')
    await until(() =>
      expect(toast.items.some((item) => item.type === 'error' && item.message === en['editor.notSavedSeeForm'])).toBe(
        true,
      ),
    )

    fail = false
    await wrapper.get('form').trigger('submit')
    await until(() =>
      expect(toast.items.some((item) => item.type === 'success' && item.message === en['toast.saved'])).toBe(true),
    )
    expect(toast.items.some((item) => item.type === 'error')).toBe(false)
  })

  it.each([
    ['a server error', 500, { error: 'Internal Server Error', code: 'INTERNAL' }],
    ['a refused size', 413, { error: 'payload too large', code: 'PAYLOAD_TOO_LARGE' }],
  ])(
    'takes the toast of an earlier save that failed with %s down when the next save is stopped at a field',
    async (_name, status, answer) => {
      unregisterAll.push(registerEndpoint('/api/admin/widgets/w1', { method: 'GET', handler: () => baseRecord() }))
      unregisterAll.push(
        registerEndpoint('/api/widgets/w1', {
          method: 'PATCH',
          handler: (event) => {
            setResponseStatus(event, status)
            return answer
          },
        }),
      )

      const toast = useToast()
      const wrapper = await mountEditor({ props: { collection: 'widgets', id: 'w1' } })

      await wrapper.get('input').setValue('New title')
      await wrapper.get('form').trigger('submit')
      await until(() => expect(toast.items.some((item) => item.message === en['editor.notSavedSeeForm'])).toBe(true))

      await wrapper.get('input').setValue('')
      await wrapper.get('form').trigger('submit')
      await until(() =>
        expect(wrapper.find('.editor__error .editor__error-text').text()).toMatch(
          new RegExp(`^${en['editor.notSaved']} ${en['gaps.emptyList_one']}\\s*Title`),
        ),
      )
      expect(wrapper.get('input').attributes('aria-invalid')).toBe('true')
      expect(toast.items.filter((item) => item.type !== 'success')).toEqual([])
    },
  )

  it('brings the error notice into view when a save fails without a field to point to', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/widgets/w1', { method: 'GET', handler: () => baseRecord() }))
    unregisterAll.push(
      registerEndpoint('/api/widgets/w1', {
        method: 'PATCH',
        handler: (event) => {
          setResponseStatus(event, 500)
          return { error: 'Internal Server Error', code: 'INTERNAL' }
        },
      }),
    )
    const scrolled: Element[] = []
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value(this: HTMLElement) {
        scrolled.push(this)
      },
    })
    onTestFinished(() => {
      Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView')
    })
    const wrapper = await mountEditor({ props: { collection: 'widgets', id: 'w1' } })

    await wrapper.get('input').setValue('New title')
    await wrapper.get('form').trigger('submit')
    await until(() => expect(scrolled).toContain(wrapper.get('.editor__error').element))
  })

  it('offers the error id of a server error to copy in the banner, and none for a refusal the form shows', async () => {
    let fail = true
    unregisterAll.push(registerEndpoint('/api/admin/widgets/w1', { method: 'GET', handler: () => baseRecord() }))
    unregisterAll.push(
      registerEndpoint('/api/widgets/w1', {
        method: 'PATCH',
        handler: (event) => {
          setResponseStatus(event, fail ? 500 : 400)
          return fail
            ? { error: 'Internal Server Error', code: 'INTERNAL' }
            : {
                error: 'title: required',
                code: 'VALIDATION',
                details: { fields: [{ field: 'title', message: 'required' }] },
              }
        },
      }),
    )
    const wrapper = await mountEditor({ props: { collection: 'widgets', id: 'w1' } })

    await wrapper.get('input').setValue('New title')
    await wrapper.get('form').trigger('submit')
    await until(() => expect(wrapper.find('.editor__error').exists()).toBe(true))
    const copy = wrapper
      .findAll('.editor__error button')
      .filter((button) => button.attributes('aria-label')?.startsWith('Copy error ID '))
    expect(copy).toHaveLength(1)
    const id = copy[0]!.attributes('aria-label')!.replace(/^Copy error ID /, '')
    expect(wrapper.get('.editor__error .ui-message-lines__technical').text()).toContain(id)
    expect(wrapper.get('.editor__error-text').text().split(id)).toHaveLength(2)

    fail = false
    await wrapper.get('form').trigger('submit')
    await until(() =>
      expect(wrapper.find('.editor__error .ui-message-lines__message').text()).toBe(
        `${en['editor.notSaved']} ${en['editor.invalidFields_one']}`,
      ),
    )
    expect(wrapper.get('.editor__error li').text()).toBe(`Title: ${en['validation.required']}`)
    expect(wrapper.get('.editor__error .fix-line').text()).toContain(en['editor.invalidFields.fix_one'])
    expect(
      wrapper
        .findAll('.editor__error button')
        .some((button) => button.attributes('aria-label')?.startsWith('Copy error ID ')),
    ).toBe(false)
  })

  it('reports a record that does not exist instead of throwing, and shows no form', async () => {
    unregisterAll.push(
      registerEndpoint('/api/admin/widgets/w404', {
        method: 'GET',
        handler: (event) => {
          setResponseStatus(event, 404)
          return { error: 'not found', code: 'NOT_FOUND' }
        },
      }),
    )
    const wrapper = await mountEditor({ props: { collection: 'widgets', id: 'w404' } })
    expect(wrapper.emitted('missing')).toEqual([[]])
    expect(wrapper.find('form').exists()).toBe(false)
  })

  it('puts the focus on the first field a refused save marked', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/widgets/w1', { method: 'GET', handler: () => baseRecord() }))

    const wrapper = await mountEditor({ props: { collection: 'widgets', id: 'w1' }, attachTo: document.body })
    await wrapper.get('input').setValue('')
    await wrapper.get('form').trigger('submit')

    await until(() => expect(document.activeElement).toBe(wrapper.get('input').element))
    expect(wrapper.get('input').attributes('aria-invalid')).toBe('true')
    wrapper.unmount()
  })

  it('hands its fields a read-only view of the values, so a write past setField is refused and reported', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/widgets/w1', { method: 'GET', handler: () => baseRecord() }))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    const wrapper = await mountEditor({ props: { collection: 'widgets', id: 'w1' } })
    const exposed = boundaryCast<EditorExpose>(wrapper.vm, 'json')
    exposed.values.title = 'Written in place'

    expect(isReadonly(exposed.values)).toBe(true)
    expect(exposed.values.title).toBe('Old title')
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('target is readonly'), expect.anything())
    warn.mockRestore()
  })

  it('exposes the saved record apart from what the editor holds, so a version can be compared with the saved state', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/widgets/w1', { method: 'GET', handler: () => baseRecord() }))

    const wrapper = await mountEditor({ props: { collection: 'widgets', id: 'w1' } })
    await wrapper.get('input').setValue('Unsaved title')

    const exposed = boundaryCast<EditorExpose>(wrapper.vm, 'json')
    expect(exposed.values.title).toBe('Unsaved title')
    expect(exposed.savedValues).toMatchObject({ title: 'Old title' })
  })

  it('maps a 400 field error from the save response onto the field', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/widgets/w1', { method: 'GET', handler: () => baseRecord() }))

    unregisterAll.push(
      registerEndpoint('/api/widgets/w1', {
        method: 'PATCH',
        handler: (event) => {
          setResponseStatus(event, 400)
          return {
            error: 'Validation failed',
            code: 'VALIDATION',
            retryable: false,
            details: { fields: [{ field: 'title', message: 'Title is already taken' }] },
          }
        },
      }),
    )

    const wrapper = await mountEditor({ props: { collection: 'widgets', id: 'w1' } })

    await wrapper.get('input').setValue('Duplicate title')
    await wrapper.get('form').trigger('submit')
    await until(() => {
      const alerts = wrapper.findAll('[role="alert"]').map((node) => node.text())
      expect(alerts).toContain(en['validation.refused'])
    })
  })

  it('saves a single collection with no localized fields (Redirects) without sending a locale', async () => {
    unregisterAll.push(
      registerEndpoint('/api/redirects', {
        method: 'GET',
        handler: () => ({ id: 'redirects', rules: [], createdAt: 0, updatedAt: 0 }),
      }),
    )

    let receivedBody: Record<string, unknown> | null = null
    unregisterAll.push(
      registerEndpoint('/api/redirects', {
        method: 'PUT',
        handler: async (event) => {
          receivedBody = boundaryCast<Record<string, unknown>>(await readBody(event), 'json')
          return { ...receivedBody, id: 'redirects' }
        },
      }),
    )

    const wrapper = await mountEditor({ props: { collection: 'redirects', id: 'single' } })

    await wrapper.get('textarea').setValue('[{"from":"/a","to":"/b"}]')
    await wrapper.get('form').trigger('submit')
    await until(() => expect(receivedBody).not.toBeNull())

    expect(receivedBody).toEqual({ rules: [{ from: '/a', to: '/b' }] })
    expect(receivedBody).not.toHaveProperty('locale')
  })

  it('offers no save while a stored record is unchanged, and says why', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/widgets/w1', { method: 'GET', handler: () => baseRecord() }))

    let writes = 0
    unregisterAll.push(
      registerEndpoint('/api/widgets/w1', {
        method: 'PATCH',
        handler: () => {
          writes += 1
          return baseRecord()
        },
      }),
    )

    const wrapper = await mountEditor({ props: { collection: 'widgets', id: 'w1', actions: true } })

    const save = wrapper.get('button[type="submit"]')
    expect(save.attributes('aria-disabled')).toBe('true')
    expect(save.attributes('disabled')).toBeUndefined()
    expect(save.attributes('title')).toBeUndefined()
    expect(save.text()).toBe(en['editorStatus.word.saved'])

    await wrapper.get('form').trigger('submit')
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(writes).toBe(0)

    await wrapper.get('input').setValue('New title')
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeUndefined()
  })

  it('offers a save for a record that does not exist yet, even before it is edited', async () => {
    const wrapper = await mountEditor({ props: { collection: 'widgets', id: 'new', actions: true } })

    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeUndefined()
  })

  it('keeps an existing record read-only and its save disabled without the update capability', async () => {
    unregisterAll.push(
      registerEndpoint('/api/admin/readonlyWidgets/w1', { method: 'GET', handler: () => baseRecord() }),
    )

    const wrapper = await mountEditor({ props: { collection: 'readonlyWidgets', id: 'w1', actions: true } })

    expect(wrapper.get('button[type="submit"]').attributes('aria-disabled')).toBe('true')
    expect(wrapper.get('input').attributes('readonly')).toBeDefined()

    await wrapper.get('input').setValue('Attempted edit')
    expect(wrapper.get('button[type="submit"]').attributes('aria-disabled')).toBe('true')
  })

  it('offers no save for a new record without the create capability', async () => {
    const wrapper = await mountEditor({ props: { collection: 'readonlyWidgets', id: 'new', actions: true } })

    expect(wrapper.get('button[type="submit"]').attributes('aria-disabled')).toBe('true')
  })

  it('keeps the singleton form read-only and its save disabled without the set capability', async () => {
    unregisterAll.push(
      registerEndpoint('/api/readonlyRedirects', {
        method: 'GET',
        handler: () => ({ id: 'readonlyRedirects', rules: [], createdAt: 0, updatedAt: 0 }),
      }),
    )

    const wrapper = await mountEditor({ props: { collection: 'readonlyRedirects', id: 'single', actions: true } })

    expect(wrapper.get('button[type="submit"]').attributes('aria-disabled')).toBe('true')
    expect(wrapper.get('textarea').attributes('readonly')).toBeDefined()
  })
})

describe('CollectionEditor when the session expired while editing', () => {
  const unregisterAll: (() => void)[] = []

  afterEach(async () => {
    await unmountEditors()
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useAuth().reset()
    useToast().clear()
  })

  beforeAll(async () => {
    const router = useRouter()
    await router.push('/admin/widgets/new')
    await router.push('/admin/login')
    await router.push('/')
  })

  type Answer = 'expired' | 'ok' | 'conflict'

  function sessionToasts() {
    return useToast().items.filter((item) => item.message === en['error.sessionExpiredShort'])
  }

  async function signedInEditor(meAnswers: { id: string; username: string }, answers: Answer[] = ['expired', 'ok']) {
    unregisterAll.push(
      registerEndpoint('/api/login', {
        method: 'POST',
        handler: () => ({
          token: 'seeded-token',
          identity: { id: 'u1', claims: { username: 'ada', roles: ['admin'] } },
        }),
      }),
    )
    const me = { requests: 0 }
    unregisterAll.push(
      registerEndpoint('/api/me', {
        method: 'GET',
        handler: () => {
          me.requests++
          return { id: meAnswers.id, claims: { username: meAnswers.username, roles: ['admin'] } }
        },
      }),
    )
    unregisterAll.push(registerEndpoint('/api/admin/widgets/w1', { method: 'GET', handler: () => baseRecord() }))
    const writes: Record<string, unknown>[] = []
    unregisterAll.push(
      registerEndpoint('/api/widgets/w1', {
        method: 'PATCH',
        handler: async (event) => {
          const body = boundaryCast<Record<string, unknown>>(await readBody(event), 'json')
          writes.push(body)
          const answer = answers[writes.length - 1] ?? 'ok'
          if (answer === 'expired') {
            setResponseStatus(event, 401)
            return { error: 'not authenticated', code: 'UNAUTHENTICATED', retryable: false }
          }
          if (answer === 'conflict') {
            setResponseStatus(event, 409)
            return { error: 'title already used', code: 'CONFLICT', retryable: false }
          }
          return { ...baseRecord(), ...body }
        },
      }),
    )

    await useAuth().login('ada', 'secret')
    schemaCalls.load = 0
    schemaCalls.clear = 0
    useToast().clear()
    const wrapper = await mountEditor({ props: { collection: 'widgets', id: 'w1' } })
    await wrapper.get('input').setValue('New title')
    await wrapper.get('form').trigger('submit')
    await until(() => expect(wrapper.find('.editor__session').exists()).toBe(true))
    return { wrapper, me, writes }
  }

  it('keeps the input and shows the sign-in notice with a link that opens in a new tab', async () => {
    const { wrapper, me } = await signedInEditor({ id: 'u1', username: 'ada' })

    const notice = wrapper.get('.editor__session')
    expect(notice.attributes('role')).toBe('alert')
    expect(notice.text()).toContain(en['error.sessionExpired'])
    expect(notice.text()).toContain(en['error.sessionExpired.fix'])
    const link = notice.get('a')
    expect(link.attributes('href')).toBe('/admin/login')
    expect(link.attributes('target')).toBe('_blank')
    expect(link.attributes('rel')).toBe('noopener')
    expect(link.text()).toBe(en['session.signInNewTab'])
    expect(wrapper.findAll('[role="alert"]')).toHaveLength(1)
    expect(wrapper.get('input').element.value).toBe('New title')
    expect(sessionToasts()).toHaveLength(1)
    expect(me.requests).toBe(0)
  })

  it('keeps the same notice and replaces its toast on a second save while still signed out', async () => {
    const { wrapper, writes } = await signedInEditor({ id: 'u1', username: 'ada' }, ['expired', 'expired'])
    const notice = wrapper.get('.editor__session').element
    const firstToast = sessionToasts()[0]?.id

    await wrapper.get('form').trigger('submit')
    await until(() => expect(writes).toHaveLength(2))
    await until(() => expect(sessionToasts()[0]?.id).not.toBe(firstToast))

    expect(sessionToasts()).toHaveLength(1)
    expect(useToast().items.filter((item) => item.type === 'warning')).toHaveLength(1)
    expect(wrapper.get('.editor__session').element).toBe(notice)
    expect(wrapper.get('input').element.value).toBe('New title')
  })

  it('saves the kept input on the next try, drops the session toast, then rechecks the session and reloads the schema', async () => {
    const { wrapper, me, writes } = await signedInEditor({ id: 'u1', username: 'ada' })

    await wrapper.get('form').trigger('submit')
    await until(() => expect(useToast().items.at(-1)).toMatchObject({ type: 'success', message: en['toast.saved'] }))
    await until(() => expect(schemaCalls.load).toBe(1))

    expect(writes).toEqual([
      { locale: 'en', title: 'New title' },
      { locale: 'en', title: 'New title' },
    ])
    expect(wrapper.find('.editor__session').exists()).toBe(false)
    expect(sessionToasts()).toHaveLength(0)
    expect(me.requests).toBe(2)
    expect(schemaCalls.clear).toBe(0)
    expect(useAuth().identity.value?.id).toBe('u1')
  })

  it('replaces the notice with the form error when the next save fails for another reason', async () => {
    const { wrapper } = await signedInEditor({ id: 'u1', username: 'ada' }, ['expired', 'conflict'])

    await wrapper.get('form').trigger('submit')
    await until(() => expect(wrapper.find('.editor__session').exists()).toBe(false))

    expect(wrapper.get('.editor__error').text()).toContain(en['editor.saveConflict'])
    expect(wrapper.get('.editor__error').text()).not.toContain('title already used')
    expect(sessionToasts()).toHaveLength(0)
  })

  it('writes nothing and keeps the input on the page when the session has passed to another account since it expired', async () => {
    reload.mockClear()
    const { wrapper, writes } = await signedInEditor({ id: 'u2', username: 'grace' })

    await wrapper.get('form').trigger('submit')
    await until(() => expect(useAccountChange().pending.value).not.toBeNull())
    await flushPromises()

    expect(writes).toHaveLength(1)
    expect(useAuth().identity.value?.id).toBe('u1')
    expect(useAccountChange().pending.value).toMatchObject({ name: 'grace', previous: 'ada' })
    expect(reload).not.toHaveBeenCalled()
    expect(wrapper.get('input').element.value).toBe('New title')
  })

  it('leaves the session alone after a save that never met an expired session', async () => {
    const { wrapper, me } = await signedInEditor({ id: 'u1', username: 'ada' })

    await wrapper.get('form').trigger('submit')
    await until(() => expect(me.requests).toBe(2))
    await wrapper.get('input').setValue('Newer title')
    await wrapper.get('form').trigger('submit')
    await new Promise((resolve) => setTimeout(resolve, 50))

    expect(me.requests).toBe(2)
  })

  it('toasts only the expired session, not the sign-in notice, when no unsaved changes are registered and the editor was sent to the sign-in page', async () => {
    unregisterAll.push(
      registerEndpoint('/api/login', {
        method: 'POST',
        handler: () => ({
          token: 'seeded-token',
          identity: { id: 'u1', claims: { username: 'ada', roles: ['admin'] } },
        }),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/widgets', {
        method: 'POST',
        handler: (event) => {
          setResponseStatus(event, 401)
          return { error: 'not authenticated', code: 'UNAUTHENTICATED', retryable: false }
        },
      }),
    )
    await useAuth().login('ada', 'secret')
    useToast().clear()
    const wrapper = await mountEditor({ props: { collection: 'widgets', id: 'new' }, route: '/admin/widgets/new' })
    expect(hasUnsavedChanges()).toBe(false)

    await wrapper.get('input').setValue('First title')
    await wrapper.get('form').trigger('submit')
    await until(() => expect(useToast().items.some((item) => item.type === 'error')).toBe(true))

    expect(useAuth().authenticated.value).toBe(false)
    expect(useRouter().currentRoute.value.path).toBe('/admin/login')
    expect(
      useToast()
        .items.filter((item) => item.type === 'error')
        .map((item) => item.message),
    ).toEqual([en['error.sessionExpiredShort']])
    expect(wrapper.find('.editor__session').exists()).toBe(false)
  })
})

describe('CollectionEditor with unsaved content kept in the browser', () => {
  const unregisterAll: (() => void)[] = []
  const KEY = draftKey('/', 'u1', 'widgets', 'w1', 'en')
  const draftOf = (values: Record<string, unknown>, updatedAt = 0): DraftEntry => ({ values, updatedAt, savedAt: 1 })

  async function openEditor() {
    unregisterAll.push(
      registerEndpoint('/api/login', {
        method: 'POST',
        handler: () => ({
          token: 'seeded-token',
          identity: { id: 'u1', claims: { username: 'ada', roles: ['admin'] } },
        }),
      }),
    )
    unregisterAll.push(registerEndpoint('/api/admin/widgets/w1', { method: 'GET', handler: () => baseRecord() }))
    await useAuth().login('ada', 'secret')
    return mountEditor({ props: { collection: 'widgets', id: 'w1' } })
  }

  afterEach(async () => {
    await unmountEditors()
    unregisterAll.splice(0).forEach((unregister) => unregister())
    drafts.entries.clear()
    useAuth().reset()
  })

  it('offers the draft, restores it as one step an undo takes back, and ignores a field the collection no longer has', async () => {
    drafts.entries.set(KEY, draftOf({ title: 'Draft title', removedField: 'x' }))
    const wrapper = await openEditor()

    const offer = wrapper.get('.editor-draft')
    expect(offer.attributes('role')).toBe('status')
    expect(offer.text()).not.toContain(en['editor.draftStale'])
    expect(offer.text()).toContain(en['editor.draftTitle'])
    expect(offer.text()).toContain(en['editor.draftUndoHint'])
    expect(offer.text()).toContain('1970')
    expect(wrapper.get('input').element.value).toBe('Old title')

    await offer
      .findAll('button')
      .find((button) => button.text() === en['editor.draftRestore'])
      ?.trigger('click')
    expect(wrapper.get('input').element.value).toBe('Draft title')
    expect(wrapper.find('.editor-draft').exists()).toBe(false)
    expect(boundaryCast<EditorExpose>(wrapper.vm, 'json').dirty).toBe(true)

    boundaryCast<EditorExpose>(wrapper.vm, 'json').undo()
    await flushPromises()
    expect(wrapper.get('input').element.value).toBe('Old title')
  })

  it('warns that the saved version changed when the draft was started from an older one', async () => {
    drafts.entries.set(KEY, draftOf({ title: 'Draft title' }, -5))
    const wrapper = await openEditor()

    const offer = wrapper.get('.editor-draft')
    expect(offer.attributes('role')).toBe('alert')
    expect(offer.text()).toContain(en['editor.draftStale'])
  })

  it('removes the draft when it is discarded and leaves the loaded content alone', async () => {
    drafts.entries.set(KEY, draftOf({ title: 'Draft title' }))
    const wrapper = await openEditor()

    await wrapper
      .get('.editor-draft')
      .findAll('button')
      .find((button) => button.text() === en['editor.draftDiscard'])
      ?.trigger('click')

    expect(wrapper.find('.editor-draft').exists()).toBe(false)
    expect(wrapper.get('input').element.value).toBe('Old title')
    await flushPromises()
    expect(drafts.entries.has(KEY)).toBe(false)
  })

  it('shows no offer for another language or another account', async () => {
    drafts.entries.set(draftKey('/', 'u1', 'widgets', 'w1', 'de'), draftOf({ title: 'Deutsch' }))
    drafts.entries.set(draftKey('/', 'u2', 'widgets', 'w1', 'en'), draftOf({ title: 'Anderes Konto' }))
    const wrapper = await openEditor()

    expect(wrapper.find('.editor-draft').exists()).toBe(false)
  })

  it('keeps typed content as a draft and drops it after a successful save', async () => {
    unregisterAll.push(
      registerEndpoint('/api/widgets/w1', {
        method: 'PATCH',
        handler: async (event) => ({
          ...baseRecord(),
          ...boundaryCast<Record<string, unknown>>(await readBody(event), 'json'),
          updatedAt: 7,
        }),
      }),
    )
    const wrapper = await openEditor()

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    onTestFinished(() => {
      vi.useRealTimers()
    })
    await wrapper.get('input').setValue('Typed title')
    await vi.advanceTimersByTimeAsync(500)
    expect(drafts.entries.get(KEY)).toMatchObject({ values: { title: 'Typed title' }, updatedAt: 0 })
    vi.useRealTimers()

    await wrapper.get('form').trigger('submit')
    await until(() => expect(drafts.entries.has(KEY)).toBe(false))
  })
})

describe('CollectionEditor and a server refusal for a field its condition hides', () => {
  const unregisterAll: (() => void)[] = []
  afterEach(async () => {
    await unmountEditors()
    unregisterAll.splice(0).forEach((unregister) => unregister())
    drafts.entries.clear()
    useToast().clear()
  })

  it('names a field the form does not show when the server refuses the write for it', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/gadgets/w1', { method: 'GET', handler: () => baseRecord() }))
    unregisterAll.push(
      registerEndpoint('/api/gadgets/w1', {
        method: 'PATCH',
        handler: (event) => {
          setResponseStatus(event, 422)
          return {
            error: 'incomplete',
            code: 'VALIDATION',
            details: { reason: 'incomplete', gaps: [{ paths: ['/code'], total: 1 }], total: 1 },
          }
        },
      }),
    )
    const wrapper = await mountEditor({ props: { collection: 'gadgets', id: 'w1' } })
    expect(wrapper.find('[data-field-key="code"]').exists()).toBe(false)

    await wrapper.get('input').setValue('New title')
    await wrapper.get('form').trigger('submit')

    await until(() =>
      expect(wrapper.find('.editor__error .ui-message-lines__message').text()).toBe(
        `${en['editor.notSaved']} ${en['gaps.emptyList_one']}`,
      ),
    )
    expect(wrapper.findAll('.editor__error li').map((line) => line.text())).toEqual(['Code (hidden, depends on Title)'])
    expect(wrapper.get('.editor__error').text()).toContain(interpolate(en['gaps.fix.hidden'], { fields: 'Title' }))
  })
})
