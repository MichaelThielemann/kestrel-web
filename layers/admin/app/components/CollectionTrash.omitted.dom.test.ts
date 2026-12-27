import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { getQuery, setResponseStatus } from 'h3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, nextTick } from 'vue'
import type { VueWrapper } from '@vue/test-utils'
import { boundaryCast } from '#kestrel/cast'
import { en } from '#kestrel-admin/i18n/en'
import type { AdminSchema, CollectionTrashItem } from '#kestrel-admin/types/api'
import type { AdminCollection } from '#kestrel-admin/types/kestrel'
import CollectionTrash from './CollectionTrash.vue'
import { useToast } from '#kestrel-admin/composables/useToast'
import { fixOf, messageOf } from '../utils/display-text'

const pages = boundaryCast<AdminCollection>(
  {
    name: 'pages',
    mode: 'multi',
    workflow: { field: 'status', live: 'published', draft: 'draft' },
    fields: {
      title: { type: 'text', label: 'Title' },
      size: { type: 'number', label: 'Size' },
      status: {
        type: 'enum',
        label: 'Status',
        options: {
          choices: [
            { value: 'draft', label: 'Draft' },
            { value: 'published', label: 'Published' },
          ],
        },
      },
    },
    capabilities: {
      trash: { method: 'GET', path: '/admin/pages/trash' },
      restoreFromTrash: { method: 'POST', path: '/admin/pages/trash/:entry/restore' },
      restoreTranslationFromTrash: { method: 'POST', path: '/admin/pages/trash/:entry/restore-translation' },
      readAny: { method: 'GET', path: '/admin/pages/:id' },
    },
  },
  'json',
)
const schema = boundaryCast<AdminSchema>(
  {
    locales: { all: ['en', 'de'], primary: 'en', prefixPrimary: false },
    collections: [pages],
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

type Answer = Record<string, unknown> & { refused?: true }

const text = (key: keyof typeof en, params: Record<string, string | number> = {}) =>
  Object.entries(params).reduce<string>((s, [k, v]) => s.replace(`{${k}}`, String(v)), en[key])
const entry = (id: string, title: string, over: Partial<CollectionTrashItem> = {}) =>
  boundaryCast<CollectionTrashItem>(
    {
      id,
      type: 'pages',
      documentId: `d-${id}`,
      kind: 'document',
      locale: 'en',
      fields: { title, status: 'draft' },
      deletedAt: Date.now() - 1000,
      deletedBy: null,
      expiresAt: Date.now() + 1e9,
      translations: [],
      ...over,
    },
    'json',
  )
const asks = (...omit: { field: string; path?: string; reason: string }[]): Answer => ({
  refused: true,
  reason: omit[0]?.reason,
  omit,
})
const NO_TEASER = { field: 'teaser', reason: 'no-field' }
const NO_NOTE = { field: 'note', reason: 'no-field' }

let items: CollectionTrashItem[] = []
let sent: Record<string, unknown>[] = []
let answers: Record<string, Answer[]> = {}
const unregister: (() => void)[] = []
const mounted: VueWrapper[] = []

function restores(id: string, route: 'restore' | 'restore-translation') {
  unregister.push(
    registerEndpoint(`/api/admin/pages/trash/${id}/${route}`, {
      method: 'POST',
      handler: (event) => {
        sent.push({ id, ...getQuery(event) })
        const { refused, ...answer } = answers[id]?.shift() ?? {}
        if (refused) {
          setResponseStatus(event, 409)
          return { error: 'cannot come back', code: 'CONFLICT', retryable: false, details: answer }
        }
        items = items.filter((row) => row.id !== id)
        return { id: `d-${id}`, updatedAt: 10, ...answer }
      },
    }),
  )
}

beforeEach(() => {
  sent = []
  answers = {}
  useToast().clear()
  unregister.push(
    registerEndpoint('/api/admin/pages/trash', {
      method: 'GET',
      handler: () => ({ items, total: items.length, recordsActor: false }),
    }),
  )
  unregister.push(
    registerEndpoint('/api/admin/pages/d-e1', { method: 'GET', handler: () => ({ id: 'd-e1', updatedAt: 20 }) }),
  )
  for (const id of ['e1', 'e2']) restores(id, 'restore')
  restores('e1-de', 'restore-translation')
})

afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount()
  for (const off of unregister.splice(0)) off()
})

async function restoreOf(...titles: string[]) {
  const wrapper = await mountSuspended(CollectionTrash, {
    props: { collection: 'pages', plural: 'Pages', schema: pages },
    attachTo: document.body,
  })
  mounted.push(wrapper)
  await vi.waitFor(() => expect(wrapper.text()).toContain(titles[0] ?? items[0]?.fields.title))
  if (titles.length === 1)
    await wrapper.get(`[aria-label="${text('trash.restoreItem', { name: titles[0] ?? '' })}"]`).trigger('click')
  else if (titles.length > 1) {
    for (const box of wrapper.findAll('tbody input[type="checkbox"]')) await box.setValue(true)
    await wrapper
      .findAll('button')
      .find((button) => button.text() === en['trash.restore'])
      ?.trigger('click')
  }
  return wrapper
}

const dialog = () => document.querySelector('[role="dialog"]')
const button = (label: string) =>
  [...(dialog()?.querySelectorAll('button') ?? [])].find((candidate) => candidate.textContent?.trim() === label)
const asked = (...said: string[]) =>
  vi.waitFor(() => {
    for (const part of said) expect(dialog()?.textContent).toContain(part)
  })

describe('an entry of the trash of which parts cannot come back', () => {
  it('asks with the fields it would lose, sends exactly these, and asks about the public page on its own', async () => {
    items = [entry('e1', 'Home')]
    answers.e1 = [
      asks(NO_TEASER, { field: 'size', reason: 'value-mismatch' }),
      { refused: true, reason: 'confirm' },
      { status: 'published' },
    ]
    await restoreOf('Home')

    await asked(
      text('trash.restoreDialog.titleNamed', { name: 'Home' }),
      en['trash.omit.warn'],
      text('trash.omitted.no-field', { places: 'Teaser' }),
      text('trash.omitted.value-mismatch', { places: 'Size' }),
      `${en['trash.omit.fix']} ${en['trash.omit.enterFix']}`,
    )
    expect(dialog()?.querySelector('[role="alert"]')?.textContent).toContain('Teaser')
    expect(dialog()?.textContent).not.toContain(en['trash.restoreDialog.status'])
    expect(button(en['trash.omit.confirm'])?.className).toContain('ui-button--danger-primary')
    button(en['trash.omit.confirm'])?.click()

    await asked(en['trash.restoreDialog.warn'])
    expect(dialog()?.textContent).not.toContain('Teaser')
    button(en['trash.restore'])?.click()

    await vi.waitFor(() => expect(sent).toHaveLength(3))
    expect(sent).toEqual([
      { id: 'e1' },
      { id: 'e1', omitFields: 'teaser,size' },
      { id: 'e1', omitFields: 'teaser,size', confirmed: 'true' },
    ])
    await vi.waitFor(() => expect(dialog()).toBeNull())
  })

  it('shows the value beside a field whose content has to be entered again', async () => {
    items = [entry('e1', 'Home', { fields: { title: 'Home', size: 'xl' } })]
    answers.e1 = [asks({ field: 'size', reason: 'value-mismatch' })]
    await restoreOf('Home')
    await asked(text('trash.omitted.value-mismatch', { places: 'Size “xl”' }), en['trash.omit.enterFix'])
  })

  it('asks again when the parts are others by now', async () => {
    items = [entry('e1', 'Home')]
    answers.e1 = [asks(NO_TEASER), asks(NO_TEASER, NO_NOTE)]
    await restoreOf('Home')
    await asked(text('trash.omitted.no-field', { places: 'Teaser' }))
    button(en['trash.omit.confirm'])?.click()

    await asked(text('trash.omitted.no-field', { places: 'Note, Teaser' }))
    button(en['trash.omit.confirm'])?.click()
    await vi.waitFor(() => expect(sent.at(-1)).toEqual({ id: 'e1', omitFields: 'teaser,note' }))
  })

  it('leaves the entry in the trash on a no', async () => {
    items = [entry('e1', 'Home')]
    answers.e1 = [asks(NO_TEASER)]
    const wrapper = await restoreOf('Home')
    await asked(en['trash.omit.warn'])
    button(en['common.cancel'])?.click()

    await vi.waitFor(() => expect(dialog()).toBeNull())
    expect(sent).toHaveLength(1)
    expect(wrapper.text()).toContain('Home')
  })

  it('asks about what is lost and about what is public again one after the other', async () => {
    items = [entry('e1', 'Home'), entry('e2', 'About')]
    answers = { e1: [asks(NO_TEASER)], e2: [{ refused: true, reason: 'confirm' }] }
    await restoreOf('Home', 'About')

    await asked(text('trash.restoreDialog.titleNamed', { name: 'Home' }), en['trash.omit.warn'], en['trash.omit.next'])
    expect(dialog()?.textContent).not.toContain('About')
    button(en['trash.omit.confirm'])?.click()
    await asked(text('trash.restoreDialog.titleNamed', { name: 'About' }), en['trash.restoreDialog.warn'])
    expect(sent.slice(2)).toEqual([{ id: 'e1', omitFields: 'teaser' }])
    button(en['trash.restore'])?.click()
    await vi.waitFor(() => expect(sent.slice(3)).toEqual([{ id: 'e2', confirmed: 'true' }]))
  })

  it('still asks about the public page after a no to the loss, and restores only that one', async () => {
    items = [entry('e1', 'Home'), entry('e2', 'About')]
    answers = { e1: [asks(NO_TEASER)], e2: [{ refused: true, reason: 'confirm' }] }
    await restoreOf('Home', 'About')

    await asked(en['trash.omit.warn'])
    button(en['trash.omit.leave'])?.click()
    await asked(text('trash.restoreDialog.titleNamed', { name: 'About' }), en['trash.restoreDialog.warn'])
    button(en['trash.restore'])?.click()
    await vi.waitFor(() => expect(useToast().items).toHaveLength(1))
    expect(sent.slice(2)).toEqual([{ id: 'e2', confirmed: 'true' }])
    expect(dialog()).toBeNull()
  })

  it('names what each of several entries loses, all of them however many', async () => {
    const ids = Array.from({ length: 10 }, (_, at) => `f${String(at)}`)
    for (const id of ids) restores(id, 'restore')
    items = ids.map((id) => entry(id, `Page ${id}`))
    answers = Object.fromEntries(ids.map((id) => [id, [asks(NO_TEASER)]]))
    await restoreOf(...ids.map((id) => `Page ${id}`))
    await asked(text('trash.omit.warnPlural', { n: 10 }), en['trash.omit.status'], ...ids.map((id) => `Page ${id}`))
    expect(dialog()?.textContent?.split(en['trash.omit.fix'])).toHaveLength(2)
    expect(button(text('trash.omit.confirmEntries', { n: 10 }))?.className).toContain('ui-button--danger-primary')
  })

  it('takes the second click of a double click for no answer', async () => {
    items = [entry('e1', 'Home')]
    answers.e1 = [asks(NO_TEASER)]
    await restoreOf('Home')
    await asked(en['trash.omit.warn'])
    button(en['trash.omit.confirm'])?.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 2 }))
    await nextTick()
    expect(sent).toHaveLength(1)
    expect(dialog()).not.toBeNull()
  })

  it('asks about a translation of its own and counts it with its entry', async () => {
    items = [entry('e1', 'Home', { translations: [{ id: 'e1-de', locale: 'de' }] })]
    answers['e1-de'] = [asks(NO_NOTE)]
    await restoreOf('Home')
    await asked(
      text('trash.restoreDialog.titleNamed', { name: 'Home (DE)' }),
      en['trash.omit.warnTranslation'],
      text('trash.omitted.no-field', { places: 'Note' }),
      text('trash.restoreDialog.alreadyNamed', { name: 'Home' }),
    )
    button(en['trash.omit.confirm'])?.click()

    await vi.waitFor(() => expect(sent.at(-1)).toEqual({ id: 'e1-de', omitFields: 'note', expectedUpdatedAt: '20' }))
    await vi.waitFor(() =>
      expect(useToast().items.map((toast) => messageOf(toast.message))).toEqual([en['trash.restored']]),
    )
  })

  it('shows the value a translation loses once the trash lists it on its own', async () => {
    items = [entry('e1', 'Home', { translations: [{ id: 'e1-de', locale: 'de' }] })]
    answers['e1-de'] = [asks({ field: 'size', reason: 'value-mismatch' })]
    const wrapper = await restoreOf()
    items = [entry('e1-de', 'Start', { kind: 'translation', locale: 'de', fields: { title: 'Start', size: 'xl' } })]
    await wrapper.get(`[aria-label="${text('trash.restoreItem', { name: 'Home' })}"]`).trigger('click')
    await asked(text('trash.omitted.value-mismatch', { places: 'Size “xl”' }))
  })

  it('says that a translation stayed, and why, on a no', async () => {
    items = [entry('e1', 'Home', { translations: [{ id: 'e1-de', locale: 'de' }] })]
    answers['e1-de'] = [asks(NO_NOTE)]
    await restoreOf('Home')
    await asked(en['trash.omit.warnTranslation'])
    expect(button(en['common.cancel'])).toBeUndefined()
    button(en['trash.omit.leave'])?.click()

    await asked(
      en['trash.keptReasons'],
      en['trash.refusal.omit'],
      text('trash.omitted.no-field', { places: 'Note' }),
      en['trash.refusal.omit.fix'],
    )
  })

  it('names a state the site no longer has and the one the entry has now', async () => {
    items = [entry('e1', 'Home')]
    answers.e1 = [{ status: 'draft', _replaced: [{ locale: 'en', path: '/status', value: 'legal', written: 'draft' }] }]
    await restoreOf('Home')

    const choices = text('trash.replaced.choice', {
      field: 'Status',
      value: 'Legal',
      written: en['editorStatus.word.draft'],
    })
    await vi.waitFor(() => expect(useToast().items).toHaveLength(1))
    const [toast] = useToast().items
    expect(messageOf(toast?.message ?? '')).toContain(text('trash.replaced', { choices }))
    expect(fixOf(toast?.message ?? '')).toBe(en['trash.replaced.fix'])
  })
})
