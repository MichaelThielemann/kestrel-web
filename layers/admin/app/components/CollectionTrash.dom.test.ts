import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { getQuery, readBody, setResponseStatus, type H3Event } from 'h3'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { computed } from 'vue'
import type { VueWrapper } from '@vue/test-utils'
import { boundaryCast } from '#kestrel/cast'
import { en } from '#kestrel-admin/i18n/en'
import type { AdminSchema, CollectionTrashItem } from '#kestrel-admin/types/api'
import type { AdminCollection } from '#kestrel-admin/types/kestrel'
import CollectionTrash from './CollectionTrash.vue'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useToast } from '#kestrel-admin/composables/useToast'
import { fixOf, messageOf } from '../utils/display-text'
import { spyOnTimer } from '../utils/__fixtures__/timers'

const verbs = {
  trash: { method: 'GET', path: '/admin/pages/trash' },
  restoreFromTrash: { method: 'POST', path: '/admin/pages/trash/:entry/restore' },
  restoreTranslationFromTrash: { method: 'POST', path: '/admin/pages/trash/:entry/restore-translation' },
  purgeTrash: { method: 'POST', path: '/admin/pages/trash/purge' },
  emptyTrash: { method: 'POST', path: '/admin/pages/trash/empty' },
  readAny: { method: 'GET', path: '/admin/pages/:id' },
}
const schema: AdminSchema = boundaryCast<AdminSchema>(
  {
    locales: { all: ['en', 'de'], primary: 'en', prefixPrimary: false },
    collections: [{ name: 'pages', fields: { title: { type: 'text' } }, capabilities: { ...verbs } }],
    features: [],
    capabilities: {},
  },
  'json',
)
mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
  refresh: () => Promise.resolve('ok'),
}))

const DAY = 86_400_000

function entry(id: string, title: string, over: Partial<CollectionTrashItem> = {}): CollectionTrashItem {
  const deletedAt = Date.now() - DAY
  return boundaryCast<CollectionTrashItem>(
    {
      id,
      type: 'pages',
      documentId: `d-${id}`,
      kind: 'document',
      locale: 'en',
      fields: { title },
      deletedAt,
      deletedBy: { id: 'u1', name: 'Ada' },
      expiresAt: deletedAt + 30 * DAY,
      translations: [{ id: `${id}-de`, locale: 'de' }],
      ...over,
    },
    'json',
  )
}

const text = (key: keyof typeof en, params: Record<string, string | number> = {}) =>
  Object.entries(params).reduce<string>((s, [k, v]) => s.replace(`{${k}}`, String(v)), en[key])

const unregisterAll: (() => void)[] = []
const posted: { path: string; body: unknown; query: unknown }[] = []
let items: CollectionTrashItem[] = []
let refuse: Record<string, { status: number; data: unknown }> = {}
let recordsActor = true
let purgeFails = false
let restoredStatus: string | undefined
let incomplete: Record<string, unknown> = {}
const workflow = { field: 'status', live: 'published', draft: 'draft' }
const pagesSchema = boundaryCast<AdminCollection>(
  {
    name: 'pages',
    mode: 'multi',
    workflow,
    fields: {
      status: {
        type: 'enum',
        options: {
          choices: [
            { value: 'draft', label: 'Draft' },
            { value: 'published', label: 'Published' },
          ],
        },
      },
    },
  },
  'json',
)

function post(path: string, answer: (body: unknown, event: H3Event) => unknown) {
  unregisterAll.push(
    registerEndpoint(`/api${path}`, {
      method: 'POST',
      handler: async (event) => {
        const body: unknown = await readBody(event).catch(() => undefined)
        posted.push({ path, body, query: getQuery(event) })
        return answer(body, event)
      },
    }),
  )
}

beforeEach(async () => {
  posted.length = 0
  refuse = {}
  recordsActor = true
  purgeFails = false
  restoredStatus = undefined
  incomplete = {}
  items = [
    entry('e1', 'Home', { fields: { title: 'Home', status: 'draft' } }),
    entry('e2', 'About', { translations: [], fields: { title: 'About', status: 'published' } }),
  ]
  useToast().clear()
  unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
  unregisterAll.push(
    registerEndpoint('/api/admin/pages/trash', {
      method: 'GET',
      handler: () => ({ items, total: items.length, recordsActor }),
    }),
  )
  for (const item of ['e1', 'e2']) {
    post(`/admin/pages/trash/${item}/restore`, (_body, event) => {
      const refusal =
        refuse[item] ??
        (item === 'e2' && getQuery(event).confirmed !== 'true'
          ? {
              status: 409,
              data: { error: 'confirm', code: 'CONFLICT', retryable: false, details: { reason: 'confirm' } },
            }
          : undefined)
      if (refusal) {
        setResponseStatus(event, refusal.status)
        return refusal.data
      }
      items = items.filter((row) => row.id !== item)
      return {
        id: `d-${item}`,
        updatedAt: 10,
        ...(restoredStatus === undefined ? {} : { status: restoredStatus }),
        ...(incomplete[item] ? { _incomplete: incomplete[item] } : {}),
      }
    })
  }
  post('/admin/pages/trash/e1-de/restore-translation', (_body, event) => {
    const refusal = refuse['e1-de']
    if (refusal) setResponseStatus(event, refusal.status)
    return refusal?.data ?? { id: 'd-e1', updatedAt: 11 }
  })
  post('/admin/pages/trash/purge', (body, event) => {
    if (purgeFails) {
      setResponseStatus(event, 500)
      return { error: 'down', code: 'INTERNAL', retryable: false }
    }
    const { ids } = boundaryCast<{ ids: string[] }>(body, 'json')
    items = items.filter((row) => !ids.includes(row.id))
    return { ids, skipped: [] }
  })
  post('/admin/pages/trash/empty', () => {
    const ids = items.map((row) => row.id)
    items = []
    return { ids, skipped: [] }
  })
  await useSchema().load()
})

afterEach(() => {
  unregisterAll.splice(0).forEach((unregister) => unregister())
})

type Caller = 'plain' | 'publisher' | 'writer' | 'unknown'

function schemaFor(caller: Caller): AdminCollection {
  const run = { method: 'POST', path: '/admin/pages/:id/transitions/publish' }
  const transitions = {
    publisher: [{ name: 'publish', from: ['draft'], to: 'published', comment: 'none', run }],
    writer: [{ name: 'publish', from: ['draft'], to: 'published', comment: 'none' }],
    unknown: [{ name: 'finish', from: ['draft'], to: 'finished', comment: 'none', run }],
  }
  return caller === 'plain'
    ? pagesSchema
    : boundaryCast<AdminCollection>({ ...pagesSchema, transitions: transitions[caller] }, 'json')
}

async function mountTrash(caller: Caller = 'plain') {
  const wrapper = await mountSuspended(CollectionTrash, {
    props: { collection: 'pages', plural: 'Pages', schema: schemaFor(caller) },
    attachTo: document.body,
  })
  onTestFinished(() => wrapper.unmount())
  await vi.waitFor(() => expect(wrapper.findAll('tbody tr')).toHaveLength(items.length))
  return wrapper
}

async function select(wrapper: VueWrapper, name: string) {
  const box = wrapper
    .findAll<HTMLInputElement>('tbody input[type="checkbox"]')
    .find((b) => b.attributes('aria-label') === text('media.selection.selectItem', { name }))
  await box?.setValue(true)
}

const button = (wrapper: VueWrapper, label: string) =>
  wrapper.findAll('button').find((b) => b.text() === label || b.attributes('aria-label') === label)
const dialog = () => document.body.querySelector('.ui-dialog__content')
const dialogButton = (label: string) =>
  Array.from(document.body.querySelectorAll<HTMLButtonElement>('.ui-dialog__content button')).find(
    (b) => b.textContent?.trim() === label,
  )

describe('CollectionTrash', () => {
  it('lists each entry by its title with its languages and who deleted it', async () => {
    const delays = spyOnTimer('setInterval')
    const wrapper = await mountTrash()
    expect(delays()).toContain(60000)
    const first = wrapper.findAll('tbody tr')[0]
    expect(first?.text()).toContain('Home')
    expect(first?.text()).toContain('EN, DE')
    expect(first?.text()).toContain(text('trash.deletedBy', { name: 'Ada' }))
    expect(first?.find('time').text()).toBe(new Intl.RelativeTimeFormat('en', { numeric: 'auto' }).format(29, 'day'))
  })

  it('drops the selection when another page shows', async () => {
    const many = Array.from({ length: 30 }, (_, i) => entry(`m${i}`, `Note ${i}`))
    unregisterAll.push(
      registerEndpoint('/api/admin/pages/trash', {
        method: 'GET',
        handler: (event) => {
          const offset = Number(getQuery(event).offset ?? 0)
          return { items: many.slice(offset, offset + 25), total: many.length, recordsActor }
        },
      }),
    )
    const wrapper = await mountSuspended(CollectionTrash, {
      props: { collection: 'pages', plural: 'Pages', schema: schemaFor('plain') },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(wrapper.findAll('tbody tr')).toHaveLength(25))
    await wrapper.get('thead input[type="checkbox"]').setValue(true)
    expect(wrapper.findAll('tbody input:checked')).toHaveLength(25)
    await button(wrapper, en['list.next'])?.trigger('click')
    await vi.waitFor(() => expect(wrapper.findAll('tbody tr')).toHaveLength(5))
    expect(wrapper.find('[role="toolbar"]').exists()).toBe(false)
    await button(wrapper, en['list.prev'])?.trigger('click')
    await vi.waitFor(() => expect(wrapper.findAll('tbody tr')).toHaveLength(25))
    expect(wrapper.findAll('tbody input:checked')).toHaveLength(0)
  })

  it('shows a translation on its own as such', async () => {
    items = [entry('t1', 'Home', { kind: 'translation', locale: 'de', translations: [] })]
    const wrapper = await mountTrash()
    expect(wrapper.find('tbody').text()).toContain(text('trash.kindTranslation', { locale: 'DE' }))
  })

  it('restores an entry, then its translations with the updatedAt of the write before', async () => {
    const wrapper = await mountTrash()
    await select(wrapper, 'Home')
    const delays = spyOnTimer('setTimeout', 'returnFocus')
    await button(wrapper, en['trash.restore'])?.trigger('click')

    await vi.waitFor(() => expect(wrapper.findAll('tbody tr')).toHaveLength(1))
    expect(delays()).toContain(0)
    await vi.waitFor(() =>
      expect(document.activeElement?.getAttribute('aria-label')).toBe(
        text('media.selection.selectItem', { name: 'About' }),
      ),
    )
    expect(posted.map((p) => p.path)).toEqual([
      '/admin/pages/trash/e1/restore',
      '/admin/pages/trash/e1-de/restore-translation',
    ])
    expect(posted[1]?.query).toEqual({ expectedUpdatedAt: '10' })
    expect(useToast().items.some((item) => item.message === en['trash.restored'])).toBe(true)
  })

  it('shows the status an entry had with the badge of the page list', async () => {
    const wrapper = await mountTrash()
    const rows = wrapper.findAll('tbody tr')
    expect(rows[0]?.text()).toContain('Draft')
    expect(rows[1]?.text()).toContain('Published')
    expect(rows[1]?.find('.ui-badge[data-variant="success"]').exists()).toBe(true)
    expect(rows[0]?.find('.ui-badge[data-variant="muted"]').exists()).toBe(true)
  })

  it('names no deleter when the entries record none', async () => {
    recordsActor = false
    const wrapper = await mountTrash()
    expect(wrapper.find('tbody').text()).not.toContain(text('trash.deletedBy', { name: 'Ada' }))
    expect(wrapper.find('tbody').text()).not.toContain(text('trash.deletedBy', { name: en['trash.deletedByUnknown'] }))
  })

  it('asks before a published entry comes back, and sends the confirmation with it', async () => {
    const wrapper = await mountTrash()
    await select(wrapper, 'About')
    await button(wrapper, en['trash.restore'])?.trigger('click')

    await vi.waitFor(() => expect(dialog()).not.toBeNull())
    expect(dialog()?.textContent).toContain(en['trash.restoreDialog.titleNamed'].replace('{name}', 'About'))
    expect(dialog()?.textContent).toContain(en['trash.restoreDialog.warn'])
    expect(dialog()?.querySelector('ul')?.getAttribute('role')).toBe('list')
    expect(posted.map((call) => call.query)).toEqual([{}])

    dialogButton(en['trash.restore'])?.click()
    await vi.waitFor(() => expect(wrapper.findAll('tbody tr')).toHaveLength(1))
    expect(posted.map((call) => call.query)).toEqual([{}, { confirmed: 'true' }])
  })

  it('tells a caller who may publish that a public entry comes back live', async () => {
    const wrapper = await mountTrash('publisher')
    await select(wrapper, 'About')
    await button(wrapper, en['trash.restore'])?.trigger('click')

    await vi.waitFor(() => expect(dialog()).not.toBeNull())
    expect(dialog()?.textContent).toContain(en['trash.restoreDialog.warn'])
    expect(dialogButton(en['trash.restore'])).toBeDefined()
  })

  it('tells a caller who may not publish that a public entry comes back as a draft, on a button that says so', async () => {
    const wrapper = await mountTrash('writer')
    await select(wrapper, 'About')
    await button(wrapper, en['trash.restore'])?.trigger('click')

    await vi.waitFor(() => expect(dialog()).not.toBeNull())
    expect(dialog()?.textContent).toContain(en['trash.restoreDialog.warnDraft'])
    expect(dialog()?.textContent).toContain(en['trash.restoreDialog.statusDraft'])
    expect(dialogButton(en['trash.restoreAsDraft'])).toBeDefined()
    expect(dialogButton(en['trash.restore'])).toBeUndefined()
  })

  it('keeps the hedged text while the served steps do not say whether the caller may publish', async () => {
    const wrapper = await mountTrash('unknown')
    await select(wrapper, 'About')
    await button(wrapper, en['trash.restore'])?.trigger('click')

    await vi.waitFor(() => expect(dialog()).not.toBeNull())
    expect(dialog()?.textContent).toContain(en['trash.restoreDialog.warnStepped'])
    expect(dialog()?.textContent).toContain(en['trash.restoreDialog.statusStepped'])
  })

  describe('where the server says that a public entry comes back as a draft', () => {
    const ask = (gaps: unknown[]) => ({
      status: 409,
      data: {
        error: 'confirm',
        code: 'CONFLICT',
        retryable: false,
        details: { reason: 'confirm', written: 'draft', gaps, total: gaps.length },
      },
    })
    const gap = (locale: string) => ({ locale, paths: ['/status'], total: 1 })
    const asked = async (caller: Caller, ...names: string[]) => {
      const wrapper = await mountTrash(caller)
      for (const name of names) await select(wrapper, name)
      await button(wrapper, en['trash.restore'])?.trigger('click')
      await vi.waitFor(() => expect(dialog()).not.toBeNull())
      return dialog()?.textContent ?? ''
    }

    beforeEach(() => {
      items = [entry('e2', 'About', { fields: { title: 'About', status: 'published' } })]
    })

    it.each(['publisher', 'unknown'] as const)(
      'promises nothing public, and gives the languages that share address and status as the reason, to a caller who is %s',
      async (caller) => {
        refuse.e2 = ask([gap('de')])
        const said = await asked(caller, 'About')

        expect(said).toContain(en['trash.restoreDialog.warnOffline'])
        expect(said).toContain(en['trash.restoreDialog.statusDraft'])
        expect(said).toContain(en['trash.draft.translations'])
        expect(said).toContain(en['trash.restoreDialog.publishFix'])
        for (const key of [
          'trash.restoreDialog.warn',
          'trash.restoreDialog.warnStepped',
          'trash.restoreDialog.warnDraft',
          'trash.restoreDialog.status',
        ] as const)
          expect(said).not.toContain(en[key])
        expect(dialogButton(en['trash.restoreAsDraft'])).toBeDefined()
      },
    )

    it('names the required fields that are empty', async () => {
      refuse.e2 = ask([gap('en')])
      const said = await asked('publisher', 'About')

      expect(said).toContain(text('gaps.empty', { places: 'Status (EN)' }))
      expect(said).toContain(en['trash.restoreDialog.fillFix'])
      expect(said).not.toContain(en['trash.draft.translations'])
    })

    it('names the empty fields per language and foretells nothing where the server names no other state', async () => {
      refuse.e2 = {
        status: 409,
        data: {
          error: 'confirm',
          code: 'CONFLICT',
          retryable: false,
          details: { reason: 'confirm', gaps: [gap('en'), gap('de')], total: 2 },
        },
      }
      const said = await asked('publisher', 'About')

      expect(said).toContain(text('gaps.empty', { places: 'Status (EN), Status (DE)' }))
      expect(said).toContain(en['trash.restoreDialog.warn'])
      for (const key of [
        'trash.restoreDialog.statusDraft',
        'trash.restoreDialog.fillFix',
        'trash.draft.translations',
      ] as const)
        expect(said).not.toContain(en[key])
      expect(dialogButton(en['trash.restore'])).toBeDefined()
    })

    it('gives a caller who may not publish that reason only', async () => {
      refuse.e2 = ask([gap('de')])
      const said = await asked('writer', 'About')

      expect(said).toContain(en['trash.restoreDialog.warnDraft'])
      expect(said).not.toContain(en['trash.draft.translations'])
    })

    it('counts what comes back live and what as a draft in a mixed selection, and marks each', async () => {
      items = [
        entry('e1', 'Home', { fields: { title: 'Home', status: 'published' } }),
        entry('e2', 'About', { translations: [], fields: { title: 'About', status: 'published' } }),
      ]
      refuse.e1 = ask([gap('de')])
      const said = await asked('publisher', 'Home', 'About')

      expect(said).toContain(text('trash.restoreDialog.warnMixed', { n: 2, live: 1, draft: 1 }))
      expect(
        [...document.body.querySelectorAll('.collection-trash-rows__row')].map((row) =>
          [en['trash.restoreDialog.statusDraft'], en['trash.restoreDialog.status']].map((label) =>
            row.textContent.includes(label),
          ),
        ),
      ).toEqual([
        [true, false],
        [false, true],
      ])
      expect(dialogButton(text('trash.restoreEntries', { n: 2 }))).toBeDefined()
    })
  })

  it('says why an entry is offline although every translation came back, and what to do', async () => {
    restoredStatus = 'draft'
    incomplete = { e1: { gaps: [{ locale: 'de', paths: ['/title'], total: 1 }], total: 1 } }
    items = [entry('e1', 'Home', { fields: { title: 'Home', status: 'published' } })]
    const wrapper = await mountTrash('publisher')
    await select(wrapper, 'Home')
    await button(wrapper, en['trash.restore'])?.trigger('click')

    await vi.waitFor(() =>
      expect(useToast().items.map((toast) => [toast.type, messageOf(toast.message), fixOf(toast.message)])).toEqual([
        [
          'warning',
          `${en['trash.restoredOffline']} ${en['trash.draft.translationsBack']}`,
          en['trash.draft.publishFix'],
        ],
      ]),
    )
  })

  it('says the reason inside the dialog when another entry was refused', async () => {
    restoredStatus = 'draft'
    incomplete = { e1: { gaps: [{ locale: 'de', paths: ['/title'], total: 1 }], total: 1 } }
    refuse.e2 = {
      status: 409,
      data: { error: 'taken', code: 'CONFLICT', retryable: false, details: { reason: 'path', path: '/about' } },
    }
    items = [
      entry('e1', 'Home', { fields: { title: 'Home', status: 'published' } }),
      entry('e2', 'About', { translations: [], fields: { title: 'About', status: 'draft' } }),
    ]
    const wrapper = await mountTrash('publisher')
    for (const name of ['Home', 'About']) await select(wrapper, name)
    await button(wrapper, en['trash.restore'])?.trigger('click')

    await vi.waitFor(() =>
      expect(dialog()?.textContent).toContain(`${en['trash.problems.offline']} ${en['trash.draft.translationsBack']}`),
    )
    expect(dialog()?.textContent).toContain(en['trash.draft.publishFix'])
  })

  it('warns that an entry which was public came back as a draft', async () => {
    restoredStatus = 'draft'
    const wrapper = await mountTrash('writer')
    await select(wrapper, 'About')
    await button(wrapper, en['trash.restore'])?.trigger('click')
    await vi.waitFor(() => expect(dialog()).not.toBeNull())
    dialogButton(en['trash.restoreAsDraft'])?.click()

    await vi.waitFor(() =>
      expect(useToast().items.map((toast) => [toast.type, messageOf(toast.message), fixOf(toast.message)])).toEqual([
        ['warning', `${en['trash.restoredOffline']} ${en['trash.draft.permission']}`, en['trash.draft.askFix']],
      ]),
    )
  })

  it('names the empty required fields of a restored entry and that it is offline', async () => {
    restoredStatus = 'draft'
    incomplete = { e2: { locale: 'de', gaps: [{ locale: 'de', paths: ['/status'], total: 1 }], total: 1 } }
    const wrapper = await mountTrash('writer')
    await select(wrapper, 'About')
    await button(wrapper, en['trash.restore'])?.trigger('click')
    await vi.waitFor(() => expect(dialog()).not.toBeNull())
    dialogButton(en['trash.restoreAsDraft'])?.click()

    await vi.waitFor(() =>
      expect(useToast().items.map((toast) => [toast.type, messageOf(toast.message), fixOf(toast.message)])).toEqual([
        ['warning', text('trash.restoredGaps.offline', { places: 'Status (DE)' }), en['reason.content.incomplete.fix']],
      ]),
    )
  })

  it.each([
    { came: 'as it was', status: undefined, lead: `${en['trash.restored']}.`, leadFix: undefined },
    {
      came: 'offline',
      status: 'draft',
      lead: `${en['trash.restoredOffline']} ${en['trash.draft.permission']}`,
      leadFix: en['trash.draft.askFix'],
    },
  ])(
    'names the fields of an entry that came back $came with values no longer offered',
    async ({ status, lead, leadFix }) => {
      restoredStatus = status
      const _unoffered = { locale: 'en', gaps: [{ paths: ['/tones/0', '/tones/2', '/status'], total: 3 }], total: 3 }
      post('/admin/pages/trash/e2/restore', () => ({
        id: 'd-e2',
        updatedAt: 10,
        ...(status === undefined ? {} : { status }),
        _unoffered,
      }))
      const wrapper = await mountTrash(status === undefined ? undefined : 'writer')
      await select(wrapper, 'About')
      await button(wrapper, en['trash.restore'])?.trigger('click')

      await vi.waitFor(() =>
        expect(useToast().items.map((toast) => [toast.type, messageOf(toast.message), fixOf(toast.message)])).toEqual([
          [
            'warning',
            `${lead} ${text('trash.unoffered', { places: 'Status, Tones' })}`,
            [leadFix, en['trash.unoffered.fix']].filter(Boolean).join(' '),
          ],
        ]),
      )
    },
  )

  it('names what came back without a field and that files used only there can be deleted', async () => {
    const _undeclared = {
      locale: 'en',
      places: [{ path: '/body/0/props/picture', kind: 'member', name: 'picture' }],
      total: 1,
    }
    post('/admin/pages/trash/e2/restore', () => ({
      id: 'd-e2',
      updatedAt: 10,
      body: [{ id: 'b', type: 'card', props: { picture: 'm1' } }],
      _undeclared,
    }))
    const wrapper = await mountTrash()
    await select(wrapper, 'About')
    await button(wrapper, en['trash.restore'])?.trigger('click')

    await vi.waitFor(() =>
      expect(useToast().items.map((toast) => [toast.type, messageOf(toast.message), fixOf(toast.message)])).toEqual([
        [
          'warning',
          `${en['trash.restored']}. There is no field any more for: Card (position 1) › Picture. These values are still stored and go with the next save. Files used only there count as unused: there is no warning before deleting them.`,
          en['trash.undeclared.fix'],
        ],
      ]),
    )
  })

  it('names empty required fields and values no longer offered, each with its fix', async () => {
    items = ['Home', 'About'].map((title, i) =>
      entry(`e${i + 1}`, title, { translations: [], fields: { title, status: 'draft' } }),
    )
    const gaps = { gaps: [{ paths: ['/status'], total: 1 }], total: 1 }
    post('/admin/pages/trash/e1/restore', () => ({ id: 'd-e1', updatedAt: 10, _incomplete: gaps }))
    post('/admin/pages/trash/e2/restore', () => ({ id: 'd-e2', updatedAt: 10, _unoffered: gaps }))
    const wrapper = await mountTrash()
    for (const name of ['Home', 'About']) await select(wrapper, name)
    await button(wrapper, en['trash.restore'])?.trigger('click')

    await vi.waitFor(() =>
      expect(useToast().items.map((toast) => [messageOf(toast.message), fixOf(toast.message)])).toEqual([
        [
          `${text('trash.restoredGapsPlural', { n: 2, places: '“Home”' })} ${text('trash.unoffered', { places: '“About”' })}`,
          `${en['reason.content.incomplete.fix']} ${en['trash.unoffered.fix']}`,
        ],
      ]),
    )
  })

  it('names the entry and its fields with values no longer offered inside the dialog when another was refused', async () => {
    refuse.e1 = {
      status: 409,
      data: { error: 'taken', code: 'CONFLICT', retryable: false, details: { reason: 'path', path: '/home' } },
    }
    items = ['Home', 'About'].map((title, i) =>
      entry(`e${i + 1}`, title, { translations: [], fields: { title, status: 'draft' } }),
    )
    post('/admin/pages/trash/e2/restore', () => ({
      id: 'd-e2',
      updatedAt: 10,
      _unoffered: { gaps: [{ paths: ['/status'], total: 1 }], total: 1 },
    }))
    const wrapper = await mountTrash()
    for (const name of ['Home', 'About']) await select(wrapper, name)
    await button(wrapper, en['trash.restore'])?.trigger('click')

    await vi.waitFor(() =>
      expect(dialog()?.textContent).toContain(text('trash.problems.unoffered', { name: 'About', places: 'Status' })),
    )
    const said = dialog()?.textContent ?? ''
    expect(dialog()?.querySelector('h3')?.textContent).toBe(en['trash.restored'])
    expect(said.indexOf(en['trash.problems.stayNamed'])).toBeLessThan(said.indexOf(en['trash.restored']))
    expect(said).toContain(en['trash.unoffered.fix'])
    expect(useToast().items).toEqual([])
  })

  it('leads to an entry with values no longer offered between what is wrong and what to do', async () => {
    refuse.e1 = {
      status: 409,
      data: { error: 'taken', code: 'CONFLICT', retryable: false, details: { reason: 'path', path: '/home' } },
    }
    items = ['Home', 'About'].map((title, i) =>
      entry(`e${i + 1}`, title, { translations: [], fields: { title, status: 'draft' } }),
    )
    post('/admin/pages/trash/e2/restore', () => ({
      id: 'd-e2',
      updatedAt: 10,
      _unoffered: { gaps: [{ paths: ['/status'], total: 1 }], total: 1 },
    }))
    unregisterAll.push(
      registerEndpoint('/api/admin/pages/d-e2', {
        method: 'GET',
        handler: () => ({ id: 'd-e2', title: 'About', updatedAt: 10 }),
      }),
    )
    const wrapper = await mountTrash()
    for (const name of ['Home', 'About']) await select(wrapper, name)
    await button(wrapper, en['trash.restore'])?.trigger('click')

    await vi.waitFor(() => expect(dialog()?.querySelector('a')?.textContent).toContain('Pages · About'))
    expect(dialog()?.querySelector('a')?.getAttribute('href')).toBe('/admin/pages/d-e2?locale=en')
    const said = dialog()?.textContent ?? ''
    const order = [
      text('trash.problems.unoffered', { name: 'About', places: 'Status' }),
      'Pages · About',
      en['trash.unoffered.fix'],
    ].map((part) => said.indexOf(part))
    expect(order).not.toContain(-1)
    expect(order).toEqual([...order].sort((a, b) => a - b))
  })

  it('counts several entries with values no longer offered and lists each with its link', async () => {
    refuse.e1 = {
      status: 409,
      data: { error: 'taken', code: 'CONFLICT', retryable: false, details: { reason: 'path', path: '/home' } },
    }
    items = ['Home', 'About', 'Contact'].map((title, i) =>
      entry(`e${i + 1}`, title, { translations: [], fields: { title, status: 'draft' } }),
    )
    for (const [id, title] of [
      ['e2', 'About'],
      ['e3', 'Contact'],
    ] as const) {
      post(`/admin/pages/trash/${id}/restore`, () => ({
        id: `d-${id}`,
        updatedAt: 10,
        _unoffered: { gaps: [{ paths: ['/status'], total: 1 }], total: 1 },
      }))
      unregisterAll.push(
        registerEndpoint(`/api/admin/pages/d-${id}`, {
          method: 'GET',
          handler: () => ({ id: `d-${id}`, title, updatedAt: 10 }),
        }),
      )
    }
    const wrapper = await mountTrash()
    for (const name of ['Home', 'About', 'Contact']) await select(wrapper, name)
    await button(wrapper, en['trash.restore'])?.trigger('click')

    await vi.waitFor(() =>
      expect([...(dialog()?.querySelectorAll('a') ?? [])].map((link) => link.textContent?.trim())).toEqual([
        expect.stringContaining('Pages · About'),
        expect.stringContaining('Pages · Contact'),
      ]),
    )
    expect(dialog()?.textContent).toContain(text('trash.problems.unofferedEntryPlural', { n: 2 }))
  })

  it('names several entries with values no longer offered in the sentence where the person may not open them', async () => {
    const open = schema.collections
    onTestFinished(() => {
      schema.collections = open
    })
    schema.collections = [
      boundaryCast<AdminSchema['collections'][number]>(
        { name: 'pages', capabilities: { ...verbs, readAny: undefined } },
        'json',
      ),
    ]
    refuse.e1 = {
      status: 409,
      data: { error: 'taken', code: 'CONFLICT', retryable: false, details: { reason: 'path', path: '/home' } },
    }
    items = ['Home', 'About', 'Contact'].map((title, i) =>
      entry(`e${i + 1}`, title, { translations: [], fields: { title, status: 'draft' } }),
    )
    for (const id of ['e2', 'e3'])
      post(`/admin/pages/trash/${id}/restore`, () => ({
        id: `d-${id}`,
        updatedAt: 10,
        _unoffered: { gaps: [{ paths: ['/status'], total: 1 }], total: 1 },
      }))
    const wrapper = await mountTrash()
    for (const name of ['Home', 'About', 'Contact']) await select(wrapper, name)
    await button(wrapper, en['trash.restore'])?.trigger('click')

    await vi.waitFor(() =>
      expect(dialog()?.textContent).toContain(text('trash.unoffered', { places: '“About”, “Contact”' })),
    )
    expect(dialog()?.querySelector('a')).toBeNull()
  })

  it('names at most three of the restored entries that have empty required fields', async () => {
    const gaps = { gaps: [{ paths: ['/status'], total: 1 }], total: 1 }
    incomplete = { e1: gaps, e2: gaps, e3: gaps, e4: gaps }
    items = ['Home', 'About', 'News', 'Team'].map((title, i) =>
      entry(`e${i + 1}`, title, { translations: [], fields: { title, status: 'draft' } }),
    )
    for (const n of [2, 3, 4])
      post(`/admin/pages/trash/e${n}/restore`, () => ({ id: `d-e${n}`, updatedAt: 10, _incomplete: gaps }))
    const wrapper = await mountTrash()
    for (const name of ['Home', 'About', 'News', 'Team']) await select(wrapper, name)
    await button(wrapper, en['trash.restore'])?.trigger('click')

    await vi.waitFor(() =>
      expect(useToast().items.map((toast) => messageOf(toast.message))).toEqual([
        text('trash.restoredGapsPlural', {
          n: 4,
          places: text('gaps.more', { places: '“Home”, “About”, “News”', n: 1 }),
        }),
      ]),
    )
  })

  it('keeps the warning about empty required fields until it is closed and cuts long names', async () => {
    const gaps = { gaps: [{ paths: ['/status'], total: 1 }], total: 1 }
    items = ['Harbour festival of the whole neighbourhood', 'About'].map((title, i) =>
      entry(`e${i + 1}`, title, { translations: [], fields: { title, status: 'draft' } }),
    )
    post('/admin/pages/trash/e1/restore', () => ({ id: 'd-e1', updatedAt: 10, _incomplete: gaps }))
    post('/admin/pages/trash/e2/restore', () => ({ id: 'd-e2', updatedAt: 10 }))
    const warned = vi.spyOn(useToast(), 'warning')
    onTestFinished(() => warned.mockRestore())
    const wrapper = await mountTrash()
    for (const name of ['Harbour festival of the whole neighbourhood', 'About']) await select(wrapper, name)
    await button(wrapper, en['trash.restore'])?.trigger('click')

    await vi.waitFor(() => expect(warned).toHaveBeenCalledWith(expect.anything(), 0))
    expect(useToast().items.map((toast) => messageOf(toast.message))).toEqual([
      expect.stringContaining('“Harbour festival of the whole…”'),
    ])
  })

  it('says in one sentence that all restored entries are offline', async () => {
    restoredStatus = 'draft'
    const gaps = { gaps: [{ paths: ['/status'], total: 1 }], total: 1 }
    items = ['Home', 'About'].map((title, i) =>
      entry(`e${i + 1}`, title, { translations: [], fields: { title, status: 'published' } }),
    )
    for (const n of [1, 2])
      post(`/admin/pages/trash/e${n}/restore`, () => ({
        id: `d-e${n}`,
        updatedAt: 10,
        status: 'draft',
        _incomplete: gaps,
      }))
    const wrapper = await mountTrash('writer')
    for (const name of ['Home', 'About']) await select(wrapper, name)
    await button(wrapper, en['trash.restore'])?.trigger('click')

    await vi.waitFor(() =>
      expect(useToast().items.map((toast) => messageOf(toast.message))).toEqual([
        text('trash.restoredGapsPluralAllOffline', { n: 2, places: '“Home”, “About”' }),
      ]),
    )
    expect(useToast().items.map((toast) => messageOf(toast.message))).toEqual([
      expect.stringContaining('Required fields are empty in: “Home”, “About”.'),
    ])
    expect(useToast().items.map((toast) => fixOf(toast.message))).toEqual([en['reason.content.incomplete.fix']])
  })

  it('says the empty required fields inside the dialog and in no toast when an entry was refused', async () => {
    const gaps = { gaps: [{ paths: ['/status'], total: 1 }], total: 1 }
    refuse.e1 = {
      status: 409,
      data: { error: 'taken', code: 'CONFLICT', retryable: false, details: { reason: 'path', path: '/home' } },
    }
    items = ['Home', 'About'].map((title, i) =>
      entry(`e${i + 1}`, title, { translations: [], fields: { title, status: 'draft' } }),
    )
    post('/admin/pages/trash/e2/restore', () => ({ id: 'd-e2', updatedAt: 10, _incomplete: gaps }))
    const wrapper = await mountTrash()
    for (const name of ['Home', 'About']) await select(wrapper, name)
    await button(wrapper, en['trash.restore'])?.trigger('click')

    await vi.waitFor(() =>
      expect(dialog()?.textContent).toContain(text('trash.problems.gaps', { name: 'About', places: 'Status' })),
    )
    expect(dialog()?.textContent).toContain(en['reason.content.incomplete.fix'])
    expect(dialog()?.textContent).not.toContain(en['trash.problems.restored'])
    expect(useToast().items).toEqual([])
  })

  it('leads to an entry with empty required fields between what is wrong and what to do', async () => {
    refuse.e1 = {
      status: 409,
      data: { error: 'taken', code: 'CONFLICT', retryable: false, details: { reason: 'path', path: '/home' } },
    }
    items = ['Home', 'About'].map((title, i) =>
      entry(`e${i + 1}`, title, { translations: [], fields: { title, status: 'draft' } }),
    )
    post('/admin/pages/trash/e2/restore', () => ({
      id: 'd-e2',
      updatedAt: 10,
      _incomplete: { gaps: [{ paths: ['/status'], total: 1 }], total: 1 },
    }))
    unregisterAll.push(
      registerEndpoint('/api/admin/pages/d-e2', {
        method: 'GET',
        handler: () => ({ id: 'd-e2', title: 'About', updatedAt: 10 }),
      }),
    )
    const wrapper = await mountTrash()
    for (const name of ['Home', 'About']) await select(wrapper, name)
    await button(wrapper, en['trash.restore'])?.trigger('click')

    await vi.waitFor(() => expect(dialog()?.querySelector('a')?.textContent).toContain('Pages · About'))
    expect(dialog()?.querySelector('a')?.getAttribute('href')).toBe('/admin/pages/d-e2?locale=en')
    const said = dialog()?.textContent ?? ''
    const order = [
      text('trash.problems.gaps', { name: 'About', places: 'Status' }),
      'Pages · About',
      en['reason.content.incomplete.fix'],
    ].map((part) => said.indexOf(part))
    expect(order).not.toContain(-1)
    expect(order).toEqual([...order].sort((a, b) => a - b))
  })

  it('counts several entries with empty required fields, lists each with its link and says apart why the others are drafts', async () => {
    refuse.e1 = {
      status: 409,
      data: { error: 'taken', code: 'CONFLICT', retryable: false, details: { reason: 'path', path: '/home' } },
    }
    items = ['Home', 'About', 'Contact', 'News'].map((title, i) =>
      entry(`e${i + 1}`, title, { translations: [], fields: { title, status: 'published' } }),
    )
    for (const [id, title] of [
      ['e2', 'About'],
      ['e3', 'Contact'],
      ['e4', 'News'],
    ] as const) {
      post(`/admin/pages/trash/${id}/restore`, () => ({
        id: `d-${id}`,
        updatedAt: 10,
        status: 'draft',
        ...(id === 'e4' ? {} : { _incomplete: { gaps: [{ paths: ['/status'], total: 1 }], total: 1 } }),
      }))
      unregisterAll.push(
        registerEndpoint(`/api/admin/pages/d-${id}`, {
          method: 'GET',
          handler: () => ({ id: `d-${id}`, title, updatedAt: 10 }),
        }),
      )
    }
    const wrapper = await mountTrash('writer')
    for (const name of ['Home', 'About', 'Contact', 'News']) await select(wrapper, name)
    await button(wrapper, en['trash.restore'])?.trigger('click')
    await vi.waitFor(() => expect(dialog()).not.toBeNull())
    dialogButton(text('trash.restoreAsDraftEntries', { n: 4 }))?.click()

    await vi.waitFor(() =>
      expect([...(dialog()?.querySelectorAll('a') ?? [])].map((link) => link.textContent?.trim())).toEqual([
        expect.stringContaining('Pages · About'),
        expect.stringContaining('Pages · Contact'),
        expect.stringContaining('Pages · News'),
      ]),
    )
    expect(dialog()?.textContent).toContain(text('trash.problems.emptyDraftPlural', { n: 2 }))
    expect(dialog()?.textContent).toContain(`${en['trash.problems.offline']} ${en['trash.draft.permission']}`)
    expect(dialog()?.textContent).toContain(en['trash.draft.askFix'])
    expect([...(dialog()?.querySelectorAll('h3') ?? [])].map((heading) => heading.textContent)).toEqual([
      text('trash.restoredPlural', { n: 3 }),
    ])
  })

  it.each([
    ['a link', verbs.readAny],
    ['its name where the person may not open it', undefined],
  ] as const)(
    'asks nobody to publish who may not, and leads to a draft without another cause by %s',
    async (_by, readAny) => {
      const open = schema.collections
      onTestFinished(() => {
        schema.collections = open
      })
      schema.collections = [
        boundaryCast<AdminSchema['collections'][number]>(
          { name: 'pages', fields: { title: { type: 'text' } }, capabilities: { ...verbs, readAny } },
          'json',
        ),
      ]
      refuse.e1 = {
        status: 409,
        data: { error: 'taken', code: 'CONFLICT', retryable: false, details: { reason: 'path', path: '/home' } },
      }
      items = ['Home', 'About', 'News'].map((title, i) =>
        entry(`e${i + 1}`, title, { translations: [], fields: { title, status: 'published' } }),
      )
      for (const [id, title] of [
        ['e2', 'About'],
        ['e3', 'News'],
      ] as const) {
        post(`/admin/pages/trash/${id}/restore`, () => ({
          id: `d-${id}`,
          updatedAt: 10,
          status: 'draft',
          ...(id === 'e3' ? {} : { _incomplete: { gaps: [{ paths: ['/status'], total: 1 }], total: 1 } }),
        }))
        unregisterAll.push(
          registerEndpoint(`/api/admin/pages/d-${id}`, {
            method: 'GET',
            handler: () => ({ id: `d-${id}`, title, updatedAt: 10 }),
          }),
        )
      }
      const wrapper = await mountTrash('unknown')
      for (const name of ['Home', 'About', 'News']) await select(wrapper, name)
      await button(wrapper, en['trash.restore'])?.trigger('click')
      await vi.waitFor(() => expect(dialog()).not.toBeNull())

      await vi.waitFor(() =>
        expect(dialog()?.textContent).toContain(`${en['trash.problems.offline']} ${en['trash.draft.permission']}`),
      )
      const lines = [...(dialog()?.querySelectorAll('.restore-notice') ?? [])]
      expect(lines[0]?.textContent).toContain(en['reason.content.incomplete.fix'])
      expect(lines[0]?.textContent).not.toContain(en['trash.restoredGaps.publishFix'])
      if (readAny)
        await vi.waitFor(() =>
          expect(lines[1]?.querySelector('a')?.getAttribute('href')).toBe('/admin/pages/d-e3?locale=en'),
        )
      else expect(lines[1]?.textContent).toContain('“News”')
      expect(lines[1]?.textContent).toContain(en['trash.draft.askFix'])
    },
  )

  it.each([
    [403, 'FORBIDDEN'],
    [404, 'NOT_FOUND'],
  ])('leaves the link to the holder of an address out when it cannot be read (%i)', async (status, code) => {
    refuse.e1 = {
      status: 409,
      data: {
        error: 'taken',
        code: 'CONFLICT',
        retryable: false,
        details: { reason: 'path', path: '/home', holderId: 'h1' },
      },
    }
    unregisterAll.push(
      registerEndpoint('/api/admin/pages/h1', {
        method: 'GET',
        handler: (event) => {
          setResponseStatus(event, status)
          return { error: 'no', code, retryable: false }
        },
      }),
    )
    const wrapper = await mountTrash()
    await select(wrapper, 'Home')
    await button(wrapper, en['trash.restore'])?.trigger('click')

    await vi.waitFor(() => expect(dialog()?.textContent).toContain(text('trash.refusal.path', { path: '/home' })))
    await vi.waitFor(() => expect(dialog()?.querySelector('a')).toBeNull())
    expect(dialog()?.textContent).toContain(en['trash.refusal.path.fix'])
  })

  it('reads the names of the entries in the way six at a time over all rows', async () => {
    let running = 0
    let most = 0
    items = Array.from({ length: 14 }, (_, i) =>
      entry(`e${i + 1}`, `Page ${i + 1}`, { translations: [], fields: { title: `Page ${i + 1}`, status: 'draft' } }),
    )
    for (const { id } of items) {
      post(`/admin/pages/trash/${id}/restore`, (_body, event) => {
        setResponseStatus(event, 409)
        return {
          error: 'taken',
          code: 'CONFLICT',
          retryable: false,
          details: { reason: 'path', path: `/${id}`, holderId: `h-${id}` },
        }
      })
      unregisterAll.push(
        registerEndpoint(`/api/admin/pages/h-${id}`, {
          method: 'GET',
          handler: async () => {
            running += 1
            most = Math.max(most, running)
            await new Promise((resolve) => setTimeout(resolve, 20))
            running -= 1
            return { id: `h-${id}`, title: `Holder ${id}`, updatedAt: 1 }
          },
        }),
      )
    }
    const wrapper = await mountTrash()
    for (const { fields } of items) await select(wrapper, String(fields.title))
    await button(wrapper, en['trash.restore'])?.trigger('click')

    await vi.waitFor(() => expect(dialog()?.textContent).toContain('Holder e14'))
    expect(most).toBe(6)
  })

  it('leaves a message about something else open when the result of a restore shows', async () => {
    refuse.e1 = {
      status: 409,
      data: { error: 'taken', code: 'CONFLICT', retryable: false, details: { reason: 'path', path: '/home' } },
    }
    const kept = { message: 'The picture was not saved.', fix: 'Save it again.' }
    useToast().warning(kept)
    const wrapper = await mountTrash()
    await select(wrapper, 'Home')
    await button(wrapper, en['trash.restore'])?.trigger('click')

    await vi.waitFor(() => expect(dialog()?.textContent).toContain(en['trash.problems.titleNone']))
    expect(useToast().items.map((toast) => toast.message)).toEqual([kept])
  })

  it('asks to publish again where a caller who may publish got an entry back offline', async () => {
    restoredStatus = 'draft'
    incomplete = { e2: { gaps: [{ paths: ['/status'], total: 1 }], total: 1 } }
    const wrapper = await mountTrash('publisher')
    await select(wrapper, 'About')
    await button(wrapper, en['trash.restore'])?.trigger('click')
    await vi.waitFor(() => expect(dialog()).not.toBeNull())
    dialogButton(en['trash.restore'])?.click()

    await vi.waitFor(() =>
      expect(useToast().items.map((toast) => fixOf(toast.message))).toEqual([en['trash.restoredGaps.publishFix']]),
    )
  })

  it('still says what came back when the second question is cancelled', async () => {
    const wrapper = await mountTrash('writer')
    await select(wrapper, 'Home')
    await select(wrapper, 'About')
    await button(wrapper, en['trash.restore'])?.trigger('click')
    await vi.waitFor(() => expect(dialog()).not.toBeNull())
    dialogButton(en['trash.omit.leave'])?.click()

    await vi.waitFor(() => expect(useToast().items.map((toast) => toast.message)).toEqual([en['trash.restored']]))
  })

  it('names each restored entry that has empty required fields', async () => {
    incomplete = { e1: { gaps: [{ paths: ['/status'], total: 1 }], total: 1 } }
    items = [
      entry('e1', 'Home', { fields: { title: 'Home', status: 'draft' } }),
      entry('e2', 'About', { translations: [], fields: { title: 'About', status: 'draft' } }),
    ]
    post('/admin/pages/trash/e2/restore', () => ({ id: 'd-e2', updatedAt: 10 }))
    const wrapper = await mountTrash()
    await select(wrapper, 'Home')
    await select(wrapper, 'About')
    await button(wrapper, en['trash.restore'])?.trigger('click')

    await vi.waitFor(() =>
      expect(useToast().items.map((toast) => [toast.type, messageOf(toast.message), fixOf(toast.message)])).toEqual([
        ['warning', text('trash.restoredGapsPlural', { n: 2, places: '“Home”' }), en['reason.content.incomplete.fix']],
      ]),
    )
  })

  it('names the outcome when an entry that was public came back live', async () => {
    restoredStatus = 'published'
    const wrapper = await mountTrash('publisher')
    await select(wrapper, 'About')
    await button(wrapper, en['trash.restore'])?.trigger('click')
    await vi.waitFor(() => expect(dialog()).not.toBeNull())
    dialogButton(en['trash.restore'])?.click()

    await vi.waitFor(() =>
      expect(useToast().items.map((toast) => [toast.type, toast.message])).toEqual([
        ['success', en['trash.restoredLive']],
      ]),
    )
  })

  it('restores an entry that was not public at once and lists the public ones of a mixed selection', async () => {
    const wrapper = await mountTrash()
    await select(wrapper, 'Home')
    await button(wrapper, en['trash.restore'])?.trigger('click')
    await vi.waitFor(() => expect(wrapper.findAll('tbody tr')).toHaveLength(1))
    expect(dialog()).toBeNull()
    expect(posted[0]?.query).toEqual({})
  })

  it('leaves the entry in the trash when the person declines the confirmation', async () => {
    const wrapper = await mountTrash()
    await select(wrapper, 'About')
    await button(wrapper, en['trash.restore'])?.trigger('click')
    await vi.waitFor(() => expect(dialog()).not.toBeNull())
    dialogButton(en['common.cancel'])?.click()
    await vi.waitFor(() => expect(dialog()).toBeNull())
    expect(posted).toHaveLength(1)
    expect(wrapper.findAll('tbody tr')).toHaveLength(2)
  })

  it('answers a real server error with its id and without the advice to fix a cause', async () => {
    refuse.e1 = { status: 500, data: { error: 'down', code: 'INTERNAL', retryable: false } }
    const wrapper = await mountTrash()
    await select(wrapper, 'Home')
    await button(wrapper, en['trash.restore'])?.trigger('click')
    await vi.waitFor(() => expect(dialog()).not.toBeNull())
    expect(dialog()?.textContent).toContain(en['trash.problems.stayServer.fix'])
  })

  it('tells why an entry could not come back and keeps it in the list', async () => {
    refuse.e1 = {
      status: 409,
      data: { error: 'taken', code: 'CONFLICT', retryable: false, details: { reason: 'path', path: '/home' } },
    }
    const wrapper = await mountTrash()
    await select(wrapper, 'Home')
    await button(wrapper, en['trash.restore'])?.trigger('click')

    await vi.waitFor(() => expect(dialog()).not.toBeNull())
    expect(dialog()?.textContent).toContain(en['trash.problems.titleNone'])
    expect(dialog()?.textContent).toContain(text('trash.refusal.path', { path: '/home' }))
    expect(dialog()?.textContent).toContain('Home')
    expect(wrapper.findAll('tbody tr')).toHaveLength(2)
  })

  it('adds only that the entries stay in the trash where nothing came back', async () => {
    refuse.e1 = {
      status: 409,
      data: { error: 'taken', code: 'CONFLICT', retryable: false, details: { reason: 'path', path: '/home' } },
    }
    const wrapper = await mountTrash()
    await select(wrapper, 'Home')
    await button(wrapper, en['trash.restore'])?.trigger('click')

    await vi.waitFor(() => expect(dialog()).not.toBeNull())
    expect(
      [...dialog()!.querySelectorAll('.ui-dialog__stack > .ui-failure-lines > *')].map((p) => p.textContent),
    ).toEqual([en['trash.problems.stayNamed']])
    expect(dialog()?.querySelector('.ui-progress-row__status')).toBeNull()
  })

  it('gives no advice to try again where a cause is named', async () => {
    refuse.e1 = {
      status: 400,
      data: {
        error: 'content/default: pages: invalid',
        code: 'VALIDATION',
        retryable: false,
        details: { fields: [{ field: 'title', message: 'is required' }] },
      },
    }
    const wrapper = await mountTrash()
    await select(wrapper, 'Home')
    await button(wrapper, en['trash.restore'])?.trigger('click')

    await vi.waitFor(() => expect(dialog()).not.toBeNull())
    expect(
      [...dialog()!.querySelectorAll('.ui-dialog__stack > .ui-failure-lines > *')].map((p) => p.textContent),
    ).toEqual([en['trash.problems.stayNamed']])
  })

  it('shows a refusal without any known reason as an error and not as a warning', async () => {
    refuse.e1 = { status: 400, data: { error: 'the house style says no', code: 'VALIDATION', retryable: false } }
    const wrapper = await mountTrash()
    await select(wrapper, 'Home')
    await button(wrapper, en['trash.restore'])?.trigger('click')

    await vi.waitFor(() => expect(dialog()).not.toBeNull())
    expect(dialog()?.querySelectorAll('.ui-note-line--error')).toHaveLength(1)
    expect(dialog()?.querySelector('.ui-note-line--warning')).toBeNull()
  })

  it('says for a translation that stayed why, what to do, and who holds its address', async () => {
    refuse['e1-de'] = {
      status: 409,
      data: {
        error: 'raw text',
        code: 'CONFLICT',
        retryable: false,
        details: { reason: 'path', path: '/de/start', holderId: 'other' },
      },
    }
    unregisterAll.push(
      registerEndpoint('/api/admin/pages/other', {
        method: 'GET',
        handler: () => ({ id: 'other', title: 'Harbour', updatedAt: 1 }),
      }),
    )
    const wrapper = await mountTrash()
    await select(wrapper, 'Home')
    await button(wrapper, en['trash.restore'])?.trigger('click')

    await vi.waitFor(() => expect(dialog()?.textContent).toContain(en['trash.keptReasons']))
    expect(dialog()?.textContent).toContain(`DE: ${text('trash.refusal.path', { path: '/de/start' })}`)
    expect(dialog()?.textContent).toContain(en['trash.refusal.path.fix'])
    expect(dialog()?.textContent).toContain(en['trash.refusal.holderLabel'])
    expect(dialog()?.querySelector('a[href^="/admin/pages/other"]')).not.toBeNull()
    expect(dialog()?.textContent).not.toContain('raw text')
  })

  it('names the entry with the address of a translation that stayed as it does for an entry, in the language of the address', async () => {
    refuse['e1-de'] = {
      status: 409,
      data: {
        error: 'raw text',
        code: 'CONFLICT',
        retryable: false,
        details: {
          fields: [{ field: 'slug', message: 'raw text', reason: 'taken', path: '/de/start', locale: 'de' }],
          conflicts: [{ path: '/de/start', locale: 'de', type: 'pages', id: 'other', label: 'Harbour' }],
        },
      },
    }
    unregisterAll.push(
      registerEndpoint('/api/admin/pages/other', {
        method: 'GET',
        handler: (event) => ({ id: 'other', title: getQuery(event).locale === 'de' ? 'Harbour' : '', updatedAt: 1 }),
      }),
    )
    const wrapper = await mountTrash()
    await select(wrapper, 'Home')
    await button(wrapper, en['trash.restore'])?.trigger('click')

    const holder = () => dialog()?.querySelector('a[href="/admin/pages/other?locale=de"]')?.textContent
    await vi.waitFor(() => expect(holder()).toContain('Pages · Harbour'))
    const shown = dialog()?.textContent ?? ''
    const said = [
      `DE: ${text('trash.refusal.path', { path: '/de/start' })}`,
      en['trash.refusal.holderLabel'],
      holder() ?? '',
      en['trash.refusal.path.fix'],
    ].map((part) => shown.indexOf(part))
    expect(said.every((at) => at >= 0)).toBe(true)
    expect(said).toEqual([...said].sort((a, b) => a - b))
    expect(shown).not.toContain('raw text')
  })

  it('names the entry that holds the path and links to it', async () => {
    refuse.e1 = {
      status: 409,
      data: {
        error: 'taken',
        code: 'CONFLICT',
        retryable: false,
        details: { reason: 'path', path: '/home', holderId: 'h1' },
      },
    }
    unregisterAll.push(
      registerEndpoint('/api/admin/pages/h1', {
        method: 'GET',
        handler: () => ({ id: 'h1', title: 'Start', updatedAt: 1 }),
      }),
    )
    const wrapper = await mountTrash()
    await select(wrapper, 'Home')
    await button(wrapper, en['trash.restore'])?.trigger('click')

    await vi.waitFor(() => expect(dialog()?.querySelector('a')?.textContent).toContain('Pages · Start'))
    expect(dialog()?.querySelector('a')?.getAttribute('href')).toBe('/admin/pages/h1?locale=en')
    const shown = dialog()?.textContent ?? ''
    const said = [
      text('trash.refusal.path', { path: '/home' }),
      en['trash.refusal.holderLabel'],
      'Start',
      en['trash.refusal.path.fix'],
    ].map((part) => shown.indexOf(part))
    expect(said.every((at) => at >= 0)).toBe(true)
    expect(said).toEqual([...said].sort((a, b) => a - b))
  })

  it('reports the count inside the dialog and not as a toast when only some entries came back', async () => {
    refuse.e1 = {
      status: 409,
      data: { error: 'taken', code: 'CONFLICT', retryable: false, details: { reason: 'path', path: '/home' } },
    }
    const wrapper = await mountTrash()
    await select(wrapper, 'Home')
    await select(wrapper, 'About')
    await button(wrapper, en['trash.restore'])?.trigger('click')
    await vi.waitFor(() => expect(dialog()).not.toBeNull())
    dialogButton(en['trash.restore'])?.click()

    await vi.waitFor(() => expect(dialog()?.textContent).toContain(en['trash.problems.restored']))
    expect(dialog()?.textContent).toContain(en['trash.problems.title'])
    expect(dialog()?.querySelector('.ui-progress-row__status')?.textContent).toContain(en['trash.problems.notRestored'])
    expect(useToast().items).toEqual([])
    await vi.waitFor(() => expect(wrapper.findAll('tbody tr')).toHaveLength(1))
    const kept = wrapper.findAll<HTMLInputElement>('tbody input[type="checkbox"]')
    expect(kept.map((box) => box.element.checked)).toEqual([true])
  })

  it('warns before it deletes entries for good and names what goes with them', async () => {
    const wrapper = await mountTrash()
    await select(wrapper, 'About')
    await button(wrapper, en['trash.purge'])?.trigger('click')

    await vi.waitFor(() => expect(dialog()).not.toBeNull())
    expect(dialog()?.textContent).toContain(en['trash.dialog.purgeWarnOne'])
    expect(dialog()?.textContent).toContain(en['trash.dialog.historyOne'])
    expect(posted).toEqual([])

    dialogButton(en['trash.purge'])?.click()
    await vi.waitFor(() => expect(wrapper.findAll('tbody tr')).toHaveLength(1))
    expect(posted).toEqual([{ path: '/admin/pages/trash/purge', body: { ids: ['e2'] }, query: {} }])
  })

  it('reports a failed delete for good in a dialog of its own, with the count and without a toast', async () => {
    purgeFails = true
    const wrapper = await mountTrash()
    await select(wrapper, 'About')
    await button(wrapper, en['trash.purge'])?.trigger('click')
    await vi.waitFor(() => expect(dialog()).not.toBeNull())
    dialogButton(en['trash.purge'])?.click()
    await vi.waitFor(() => expect(dialog()?.textContent).toContain(en['trash.outcome.failedTitle']))
    expect(dialog()?.textContent).toContain(text('trash.outcome.counts', { purged: 0, total: 1, remaining: 1 }))
    expect(dialog()?.textContent).not.toContain(en['trash.dialog.purgeWarnOne'])
    expect(useToast().items).toEqual([])
    expect(wrapper.findAll('tbody tr')).toHaveLength(2)
  })

  it('leaves the trash alone when the person cancels', async () => {
    const wrapper = await mountTrash()
    await select(wrapper, 'About')
    await button(wrapper, en['trash.purge'])?.trigger('click')
    await vi.waitFor(() => expect(dialog()).not.toBeNull())

    dialogButton(en['common.cancel'])?.click()
    await vi.waitFor(() => expect(dialog()).toBeNull())
    expect(posted).toEqual([])
    expect(wrapper.findAll('tbody tr')).toHaveLength(2)
  })

  it('empties the whole trash after a warning with the count', async () => {
    const wrapper = await mountTrash()
    await button(wrapper, en['trash.emptyAll'])?.trigger('click')

    await vi.waitFor(() => expect(dialog()).not.toBeNull())
    expect(dialog()?.textContent).toContain(text('trash.dialog.emptyWarn', { n: 2 }))
    dialogButton(en['trash.emptyAll'])?.click()

    await vi.waitFor(() => expect(wrapper.text()).toContain(en['trash.empty']))
    expect(posted.map((p) => p.path)).toEqual(['/admin/pages/trash/empty'])
  })

  it('empties a trash that holds one entry in the singular', async () => {
    items = items.slice(0, 1)
    const wrapper = await mountTrash()
    await button(wrapper, en['trash.emptyAll'])?.trigger('click')

    await vi.waitFor(() => expect(dialog()).not.toBeNull())
    expect(dialog()?.textContent).toContain(en['trash.dialog.emptyWarnOne'])
    expect(dialog()?.textContent).toContain(en['trash.dialog.historyOne'])
  })

  it('offers neither delete nor empty to a caller who may only restore', async () => {
    schema.collections = [
      boundaryCast<AdminSchema['collections'][number]>(
        {
          name: 'pages',
          capabilities: {
            trash: verbs.trash,
            restoreFromTrash: verbs.restoreFromTrash,
            restoreTranslationFromTrash: verbs.restoreTranslationFromTrash,
            readAny: verbs.readAny,
          },
        },
        'json',
      ),
    ]
    onTestFinished(() => {
      schema.collections = [
        boundaryCast<AdminSchema['collections'][number]>({ name: 'pages', capabilities: { ...verbs } }, 'json'),
      ]
    })
    const wrapper = await mountTrash()

    expect(button(wrapper, en['trash.emptyAll'])).toBeUndefined()
    expect(wrapper.findAll('button').some((b) => b.attributes('aria-label')?.startsWith('Delete'))).toBe(false)
  })

  it('offers the retry of a trash that cannot be read below the text of the failure', async () => {
    unregisterAll.push(
      registerEndpoint('/api/admin/pages/trash', {
        method: 'GET',
        handler: (event) => {
          setResponseStatus(event, 500)
          return { error: 'down', code: 'INTERNAL', retryable: false }
        },
      }),
    )
    const wrapper = await mountSuspended(CollectionTrash, {
      props: { collection: 'pages', plural: 'Pages', schema: schemaFor('plain') },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    await vi.waitFor(() => expect(wrapper.get('.ui-alert--error .ui-alert__actions').text()).toBe(en['common.retry']))
  })

  it('says so when the trash is empty', async () => {
    items = []
    const wrapper = await mountSuspended(CollectionTrash, {
      props: { collection: 'pages', plural: 'Pages' },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['trash.empty']))
    expect(wrapper.get('.collection-trash__bar').text()).toBe(en['trash.lede'])
    expect(button(wrapper, en['trash.emptyAll'])).toBeUndefined()
  })

  it('shows the selection bar above the pager and leaves the button that empties the trash at the end of the bar with the text', async () => {
    const wrapper = await mountTrash()
    await select(wrapper, 'Home')

    const bar = wrapper.get('.ui-bulkbar')
    expect(bar.get('.ui-bulkbar__count').text()).toBe(text('selection.count'))
    expect(bar.element.nextElementSibling?.classList.contains('list__pager')).toBe(true)
    const top = wrapper.get('.collection-trash__bar')
    expect(top.text()).toContain(en['trash.lede'])
    expect(top.find('.ui-field-help').exists()).toBe(true)
    expect(top.element.lastElementChild).toBe(button(wrapper, en['trash.emptyAll'])?.element)
    expect(wrapper.find('.ui-table-scroll table').exists()).toBe(true)
  })
})

describe('CollectionTrash with entries that are in use', () => {
  const consent = (refs: unknown[], total: number) => ({
    referrers: { 'd-e2': refs },
    total: { 'd-e2': total },
    hidden: { 'd-e2': total - refs.length },
  })
  const tracked = (answer: () => unknown) => {
    const [pages] = schema.collections
    const before = pages?.capabilities
    Object.assign(pages ?? {}, {
      capabilities: { ...verbs, referrersMany: { method: 'GET', path: '/admin/references/to/pages' } },
    })
    onTestFinished(() => {
      Object.assign(pages ?? {}, { capabilities: before })
    })
    unregisterAll.push(registerEndpoint('/api/admin/references/to/pages', { method: 'GET', handler: answer }))
  }

  it('names before a delete for good which entries use it, also those the account may not read, and sends their number', async () => {
    tracked(() => consent([{ type: 'pages', id: 'd-e1', fields: ['body'] }], 3))
    const wrapper = await mountTrash()
    await select(wrapper, 'About')
    await button(wrapper, en['trash.purge'])?.trigger('click')

    await vi.waitFor(() =>
      expect(dialog()?.querySelector('[data-test="trash-purge-used"]')?.textContent).toBe(en['trash.dialog.used']),
    )
    expect(dialog()?.textContent).toContain(text('list.deleteUsedHidden_other', { n: 2 }))
    expect(dialog()?.querySelectorAll('.ui-reference-list__item')).toHaveLength(1)
    dialogButton(en['trash.purge'])?.click()

    await vi.waitFor(() =>
      expect(posted.at(-1)).toMatchObject({
        path: '/admin/pages/trash/purge',
        body: { ids: ['e2'], breakReferences: { e2: 3 } },
      }),
    )
  })

  it('says that the use could not be checked and agrees to nothing then', async () => {
    tracked(() => {
      throw new Error('down')
    })
    const wrapper = await mountTrash()
    await select(wrapper, 'About')
    await button(wrapper, en['trash.purge'])?.trigger('click')

    await vi.waitFor(() => expect(dialog()?.textContent).toContain(en['trash.dialog.unverified']))
    dialogButton(en['trash.purge'])?.click()
    await vi.waitFor(() => expect(posted.at(-1)?.body).toEqual({ ids: ['e2'] }))
  })

  it('says after emptying how many entries stayed because they are in use, and offers exactly those', async () => {
    tracked(() => consent([], 2))
    post('/admin/pages/trash/empty', () => {
      items = items.filter((row) => row.id === 'e2')
      return { ids: ['e1'], skipped: [{ id: 'e2', reason: 'referenced', total: 2 }] }
    })
    const wrapper = await mountTrash()
    await button(wrapper, en['trash.emptyAll'])?.trigger('click')
    await vi.waitFor(() => expect(dialog()?.textContent).toContain(text('trash.dialog.emptyWarn', { n: 2 })))
    dialogButton(en['trash.emptyAll'])?.click()

    await vi.waitFor(() => expect(dialog()?.textContent).toContain(en['trash.outcome.used']))
    expect(dialog()?.textContent).toContain('About')
    expect(dialog()?.textContent).toContain(text('error.referenced_other', { n: 2 }))
    expect(useToast().items.map((toast) => messageOf(toast.message))).toContain(en['trash.purged'])
    expect(dialogButton(en['trash.omit.leave'])).toBeDefined()
    dialogButton(en['trash.purgeUsed'])?.click()
    await vi.waitFor(() => expect(dialog()?.querySelector('[data-test="trash-purge-used"]')).not.toBeNull())
    expect(dialog()?.textContent).toContain('About')
    dialogButton(en['trash.purge'])?.click()

    await vi.waitFor(() =>
      expect(posted.at(-1)).toMatchObject({
        path: '/admin/pages/trash/purge',
        body: { ids: ['e2'], breakReferences: { e2: 2 } },
      }),
    )
  })

  it('puts the focus on the button that deletes nothing with every question that takes the place of the one before', async () => {
    tracked(() => consent([], 2))
    post('/admin/pages/trash/empty', () => {
      items = items.filter((row) => row.id === 'e2')
      return { ids: ['e1'], skipped: [{ id: 'e2', reason: 'referenced', total: 2 }] }
    })
    const wrapper = await mountTrash()
    await button(wrapper, en['trash.emptyAll'])?.trigger('click')
    await vi.waitFor(() => expect(document.activeElement).toBe(dialogButton(en['common.cancel'])))
    dialogButton(en['trash.emptyAll'])?.focus()
    dialogButton(en['trash.emptyAll'])?.click()

    await vi.waitFor(() => expect(dialogButton(en['trash.purgeUsed'])).toBeDefined())
    await vi.waitFor(() => expect(document.activeElement).toBe(dialogButton(en['trash.omit.leave'])))
    dialogButton(en['trash.purgeUsed'])?.focus()
    dialogButton(en['trash.purgeUsed'])?.click()
    await vi.waitFor(() => expect(dialogButton(en['trash.purge'])).toBeDefined())
    await vi.waitFor(() => expect(document.activeElement).toBe(dialogButton(en['common.cancel'])))
    expect(posted.some(({ path }) => path === '/admin/pages/trash/purge')).toBe(false)
  })

  it.each([
    {
      name: 'a translation, whose use the check does not answer',
      kind: 'translation' as const,
      check: () => consent([], 0),
    },
    { name: 'an entry an account without the check deletes', kind: 'document' as const, check: null },
    {
      name: 'an entry whose check fails',
      kind: 'document' as const,
      check: () => {
        throw new Error('down')
      },
    },
  ])('shows the number the server names for $name, and sends it once that was seen', async ({ kind, check }) => {
    if (check !== null) tracked(check)
    items = [entry('e2', 'About', { kind, translations: [] })]
    post('/admin/pages/trash/purge', (body) => {
      const { ids, breakReferences } = boundaryCast<{ ids: string[]; breakReferences?: Record<string, number> }>(
        body,
        'json',
      )
      if ((breakReferences?.e2 ?? 0) < 3) return { ids: [], skipped: [{ id: 'e2', reason: 'referenced', total: 3 }] }
      items = []
      return { ids, skipped: [] }
    })
    const wrapper = await mountTrash()
    await select(wrapper, 'About')
    await button(wrapper, en['trash.purge'])?.trigger('click')
    await vi.waitFor(() => expect(dialogButton(en['trash.purge'])?.disabled).toBe(false))
    dialogButton(en['trash.purge'])?.click()
    await vi.waitFor(() => expect(posted.at(-1)?.body).toEqual({ ids: ['e2'] }))

    await vi.waitFor(() => expect(dialogButton(en['trash.purgeUsed'])).toBeDefined())
    expect(dialog()?.textContent).toContain(text('error.referenced_other', { n: 3 }))
    dialogButton(en['trash.purgeUsed'])?.click()
    await vi.waitFor(() => expect(dialogButton(en['trash.purge'])?.disabled).toBe(false))
    expect(dialog()?.textContent).toContain(text('error.referenced_other', { n: 3 }))
    dialogButton(en['trash.purge'])?.click()
    await vi.waitFor(() => expect(posted.at(-1)?.body).toEqual({ ids: ['e2'], breakReferences: { e2: 3 } }))
    await vi.waitFor(() => expect(dialog()).toBeNull())
  })

  it('counts entries, not their languages', async () => {
    tracked(() => ({ referrers: {}, total: {}, hidden: {} }))
    items = [entry('e1', 'Home'), entry('e3', 'Third'), entry('e2', 'About')]
    post('/admin/pages/trash/purge', () => {
      items = items.filter((row) => row.id === 'e2')
      return { ids: ['e1', 'e1-de', 'e3', 'e3-de'], skipped: [{ id: 'e2', reason: 'referenced', total: 1 }] }
    })
    const wrapper = await mountTrash()
    for (const name of ['Home', 'Third', 'About']) await select(wrapper, name)
    await button(wrapper, en['trash.purge'])?.trigger('click')
    await vi.waitFor(() => expect(dialogButton(text('trash.purgeEntries', { n: 3 }))?.disabled).toBe(false))
    dialogButton(text('trash.purgeEntries', { n: 3 }))?.click()

    await vi.waitFor(() => expect(dialog()?.textContent).toContain(en['trash.outcome.used']))
    expect(useToast().items.map((toast) => messageOf(toast.message))).toContain(text('trash.purgedPlural', { n: 2 }))
  })

  it('ends the question with the reason when the rows it is about cannot be read', async () => {
    tracked(() => consent([], 2))
    post('/admin/pages/trash/empty', () => {
      items = [entry('e1', 'Home')]
      unregisterAll.push(
        registerEndpoint('/api/admin/pages/trash', {
          method: 'GET',
          handler: (event) => {
            if (getQuery(event).offset === '0') return { items, total: 2, recordsActor }
            setResponseStatus(event, 500)
            return { error: 'down', code: 'INTERNAL', retryable: false }
          },
        }),
      )
      return { ids: [], skipped: [{ id: 'e9', reason: 'referenced', total: 2 }] }
    })
    const wrapper = await mountTrash()
    await button(wrapper, en['trash.emptyAll'])?.trigger('click')
    await vi.waitFor(() => expect(dialogButton(en['trash.emptyAll'])).toBeDefined())
    dialogButton(en['trash.emptyAll'])?.click()
    await vi.waitFor(() => expect(dialogButton(en['trash.purgeUsed'])).toBeDefined())
    dialogButton(en['trash.purgeUsed'])?.click()

    await vi.waitFor(() => expect(dialog()).toBeNull())
    expect(wrapper.get('.ui-alert--error').text()).toContain(en['trash.loadError'])
  })

  it('marks the entries of the trash that are in use', async () => {
    tracked(() => consent([], 2))
    const wrapper = await mountTrash()
    const row = (name: string) => wrapper.findAll('tbody tr').find((tr) => tr.text().includes(name))

    await vi.waitFor(() => expect(row('About')?.text()).toContain(en['media.trash.inUse']))
    expect(row('Home')?.text()).not.toContain(en['media.trash.inUse'])
  })

  it('says of an entry pages lie under that they stay without an address', async () => {
    tracked(() => consent([{ type: 'pages', id: 'd-e1', fields: ['parent'] }], 1))
    const wrapper = await mountTrash()
    await select(wrapper, 'About')
    await button(wrapper, en['trash.purge'])?.trigger('click')
    await vi.waitFor(() => expect(dialog()?.textContent).toContain(en['trash.dialog.addresses']))
  })
})

describe('CollectionTrash after a restore that left something in the trash', () => {
  const until = Date.UTC(2031, 0, 15, 12)
  const translation = () =>
    entry('e1-de', 'Start', { kind: 'translation', locale: 'de', documentId: 'd-e1', translations: [] })
  const restored = (more: Record<string, unknown>) =>
    post('/admin/pages/trash/e1/restore', () => {
      items = '_translationsInTrash' in more ? [translation()] : []
      return { id: 'd-e1', updatedAt: 10, ...more }
    })
  const trashOfFiles = () => {
    schema.capabilities = boundaryCast(
      {
        listMediaTrash: { method: 'GET', path: '/media/trash' },
        restoreMedia: { method: 'POST', path: '/media/trash/restore' },
      },
      'json',
    )
    onTestFinished(() => {
      schema.capabilities = {}
    })
    unregisterAll.push(
      registerEndpoint('/api/media/trash', {
        method: 'GET',
        handler: () => ({ items: [{ id: 'm1', filename: 'team.jpg', expiresAt: until }], total: 1 }),
      }),
    )
    post('/media/trash/restore', (body) => ({
      ids: boundaryCast<{ ids: string[] }>(body, 'json').ids,
      unchanged: [],
      skipped: [],
      renamed: [],
    }))
  }

  beforeEach(() => {
    items = [entry('e1', 'Home', { translations: [], fields: { title: 'Home', status: 'draft' } })]
  })

  it('names the other languages and the files with their date, what is gone for good, and restores both in the same step', async () => {
    trashOfFiles()
    unregisterAll.push(
      registerEndpoint('/api/admin/pages/d-e1', {
        method: 'GET',
        handler: () => ({ id: 'd-e1', updatedAt: 10, title: 'Home' }),
      }),
    )
    restored({
      _translationsInTrash: [{ id: 'e1-de', locale: 'de', expiresAt: until }],
      _missingReferences: {
        references: [
          { field: 'cover', to: 'media', id: 'm1', inTrash: true },
          { field: 'cover', to: 'media', id: 'm2', inTrash: false },
        ],
        total: 2,
      },
    })
    const wrapper = await mountTrash()
    await select(wrapper, 'Home')
    await button(wrapper, en['trash.restore'])?.trigger('click')

    await vi.waitFor(() =>
      expect(dialog()?.querySelector('.ui-dialog__title')?.textContent).toBe(en['trash.more.title']),
    )
    const part = (key: string) => dialog()?.querySelector(`[data-test="trash-more-${key}"]`)?.textContent ?? ''
    expect(part('translations')).toContain('Home (German)')
    expect(part('translations')).toContain('2031')
    expect(part('files')).toContain('team.jpg')
    expect(part('files')).toContain('2031')
    expect(part('gone')).toContain(en['trash.more.gone'])
    expect(part('gone')).toContain('“Home”: Cover')
    dialogButton(en['trash.more.confirm'])?.click()

    await vi.waitFor(() =>
      expect(posted.map(({ path, body }) => [path, body])).toEqual([
        ['/admin/pages/trash/e1/restore', undefined],
        ['/media/trash/restore', { ids: ['m1'] }],
        ['/admin/pages/trash/e1-de/restore-translation', undefined],
      ]),
    )
    await vi.waitFor(() => expect(dialog()).toBeNull())
  })

  it('offers a language of the entry that was removed on its own before', async () => {
    const french = () =>
      entry('e1-fr', 'Accueil', {
        kind: 'translation',
        locale: 'fr',
        documentId: 'd-e1',
        translations: [],
        expiresAt: until,
      })
    items = [
      ...items,
      french(),
      entry('e3-fr', 'Elsewhere', { kind: 'translation', locale: 'fr', documentId: 'd-e3', translations: [] }),
    ]
    post('/admin/pages/trash/e1/restore', () => {
      items = items.filter((row) => row.id !== 'e1')
      return { id: 'd-e1', updatedAt: 10 }
    })
    post('/admin/pages/trash/e1-fr/restore-translation', () => ({ id: 'd-e1', updatedAt: 11 }))
    unregisterAll.push(
      registerEndpoint('/api/admin/pages/d-e1', {
        method: 'GET',
        handler: () => ({ id: 'd-e1', updatedAt: 10, title: 'Home' }),
      }),
    )
    const wrapper = await mountTrash()
    await select(wrapper, 'Home')
    await button(wrapper, en['trash.restore'])?.trigger('click')

    await vi.waitFor(() =>
      expect(dialog()?.querySelector('.ui-dialog__title')?.textContent).toBe(en['trash.more.title']),
    )
    const translations = dialog()?.querySelector('[data-test="trash-more-translations"]')?.textContent ?? ''
    expect(translations).toContain('Home (French)')
    expect(translations).toContain('2031')
    expect(translations).not.toContain('Elsewhere')
    dialogButton(en['trash.more.confirm'])?.click()
    await vi.waitFor(() =>
      expect(posted.map(({ path }) => path)).toEqual([
        '/admin/pages/trash/e1/restore',
        '/admin/pages/trash/e1-fr/restore-translation',
      ]),
    )
  })

  it('says that the check failed where the trash cannot be read after a restore', async () => {
    let restoredNow = false
    unregisterAll.push(
      registerEndpoint('/api/admin/pages/trash', {
        method: 'GET',
        handler: (event) => {
          if (restoredNow && getQuery(event).limit === '100') {
            setResponseStatus(event, 500)
            return { error: 'down', code: 'INTERNAL', retryable: false }
          }
          return { items, total: items.length, recordsActor }
        },
      }),
    )
    post('/admin/pages/trash/e1/restore', () => {
      restoredNow = true
      items = []
      return { id: 'd-e1', updatedAt: 10 }
    })
    const wrapper = await mountTrash()
    await select(wrapper, 'Home')
    await button(wrapper, en['trash.restore'])?.trigger('click')

    await vi.waitFor(() =>
      expect(useToast().items.map((toast) => messageOf(toast.message))).toContainEqual(
        expect.stringContaining(en['trash.more.unread']),
      ),
    )
  })

  it('asks about a language it offered under the name the offer used', async () => {
    const french = entry('e1-fr', 'Accueil', {
      kind: 'translation',
      locale: 'fr',
      documentId: 'd-e1',
      translations: [],
      expiresAt: until,
    })
    items = [...items, french]
    post('/admin/pages/trash/e1/restore', () => {
      items = items.filter((row) => row.id !== 'e1')
      return { id: 'd-e1', updatedAt: 10 }
    })
    post('/admin/pages/trash/e1-fr/restore-translation', (_body, event) => {
      setResponseStatus(event, 409)
      return { error: 'confirm', code: 'CONFLICT', retryable: false, details: { reason: 'confirm' } }
    })
    unregisterAll.push(
      registerEndpoint('/api/admin/pages/d-e1', {
        method: 'GET',
        handler: () => ({ id: 'd-e1', updatedAt: 10, title: 'Home' }),
      }),
    )
    const wrapper = await mountTrash()
    await select(wrapper, 'Home')
    await button(wrapper, en['trash.restore'])?.trigger('click')
    await vi.waitFor(() => expect(dialog()?.querySelector('[data-test="trash-more-translations"]')).toBeTruthy())
    dialogButton(en['trash.more.confirm'])?.click()

    await vi.waitFor(() =>
      expect(dialog()?.querySelector('.ui-dialog__title')?.textContent).toBe(
        text('trash.restoreDialog.titleNamed', { name: 'Home (French)' }),
      ),
    )
  })

  it('names the entry a reference leads to while that entry can still be restored', async () => {
    post('/admin/pages/trash/e1/restore', () => {
      items = [entry('e9', 'Contact')]
      return {
        id: 'd-e1',
        updatedAt: 10,
        _missingReferences: { references: [{ field: 'related', to: 'pages', id: 'd-e9', inTrash: false }], total: 1 },
      }
    })
    const wrapper = await mountTrash()
    await select(wrapper, 'Home')
    await button(wrapper, en['trash.restore'])?.trigger('click')

    await vi.waitFor(() =>
      expect(dialog()?.querySelector('[data-test="trash-more-waiting"]')?.textContent).toContain(
        '“Home”: Related (“Contact”)',
      ),
    )
    expect(dialog()?.querySelector('[data-test="trash-more-waiting"]')?.textContent).toContain(
      en['trash.more.waiting.fix'],
    )
    expect(dialog()?.querySelector('[data-test="trash-more-gone"]')).toBeNull()
  })

  it('says of a row this account may not restore why it is not offered', async () => {
    trashOfFiles()
    delete schema.capabilities.restoreMedia
    restored({
      _missingReferences: { references: [{ field: 'cover', to: 'media', id: 'm1', inTrash: true }], total: 1 },
    })
    const wrapper = await mountTrash()
    await select(wrapper, 'Home')
    await button(wrapper, en['trash.restore'])?.trigger('click')

    await vi.waitFor(() =>
      expect(dialog()?.querySelector('[data-test="trash-more-files"]')?.textContent).toContain(
        en['trash.more.noRight'],
      ),
    )
    expect(dialogButton(en['trash.more.confirm'])).toBeUndefined()
  })

  it('offers nothing where only something is gone, and leaves the rest in the trash on the way out', async () => {
    restored({ _missingReferences: { references: [{ field: 'cover', to: 'pages', id: 'x' }], total: 1 } })
    const wrapper = await mountTrash()
    await select(wrapper, 'Home')
    await button(wrapper, en['trash.restore'])?.trigger('click')

    await vi.waitFor(() =>
      expect(dialog()?.querySelector('.ui-dialog__title')?.textContent).toBe(en['trash.more.titleNone']),
    )
    expect(dialogButton(en['trash.more.confirm'])).toBeUndefined()
    dialogButton(en['list.close'])?.click()
    await vi.waitFor(() => expect(dialog()).toBeNull())
    expect(posted).toHaveLength(1)
  })
})
