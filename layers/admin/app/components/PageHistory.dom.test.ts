import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { setResponseStatus } from 'h3'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { computed, type ComponentPublicInstance } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import type { AdminSchema, RevisionDetail, RevisionSummary } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import fullAccessSchemaFixture from '#kestrel-core/server/__fixtures__/admin-schema.json'
import type { RestoreBaseline } from '../utils/revision-restore'
import PageHistory from './PageHistory.vue'
import PageHistoryDetails from './PageHistoryDetails.vue'

const schema = boundaryCast<AdminSchema>(fullAccessSchemaFixture, 'json')

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

const FIELD_KEYS = ['slug', 'title', 'body', 'status', 'shareImage', 'parent', 'layout']
const SAVED = { slug: 'team', title: 'Team', body: [], status: 'published', shareImage: '', parent: '', layout: '' }

function baseline(over: Partial<RestoreBaseline> = {}): RestoreBaseline {
  return {
    savedValues: SAVED,
    fieldKeys: FIELD_KEYS,
    emptyValues: {},
    blocksField: 'body',
    workflow: { field: 'status', live: 'published' },
    startPage: { field: 'slug', slug: 'home' },
    sharedFields: ['shareImage', 'parent', 'layout'],
    redirects: true,
    delivery: true,
    ...over,
  }
}

function summary(id: string, createdAt: number): RevisionSummary {
  return {
    id,
    collection: 'pages',
    documentId: 'p1',
    locale: 'de',
    parentId: null,
    createdAt,
    author: { id: 'u1', name: 'Anna' },
    kind: 'save',
    label: null,
    status: 'published',
    live: true,
    bytes: 100,
    skipped: false,
  }
}

function serveHistory(snapshot: Record<string, unknown> | null) {
  const older: RevisionDetail = { ...summary('r1', 1000), snapshot }
  unregisterAll.push(
    registerEndpoint('/api/admin/pages/p1/revisions', {
      method: 'GET',
      handler: () => ({ items: [summary('r2', 2000), summary('r1', 1000)], total: 2, head: 'r2' }),
    }),
    registerEndpoint('/api/admin/pages/p1/revisions/r1', { method: 'GET', handler: () => older }),
    registerEndpoint('/api/admin/pages/p1/revisions/r2', {
      method: 'GET',
      handler: () => ({ ...summary('r2', 2000), snapshot: SAVED }),
    }),
  )
}

const unregisterAll: (() => void)[] = []

afterEach(() => {
  unregisterAll.splice(0).forEach((unregister) => unregister())
})

async function openConfirm(
  over: Partial<RestoreBaseline> = {},
  present: string[] = [],
  intoCopy = false,
  dirty = false,
) {
  const action = en[intoCopy ? 'workingCopy.loadRevision' : 'revisions.restoreAction']
  const wrapper = await mountSuspended(PageHistory, {
    props: {
      open: true,
      collection: 'pages',
      id: 'p1',
      locale: 'de',
      canLabel: false,
      canRestore: true,
      dirty,
      values: SAVED,
      restoreBaseline: baseline(over),
      fieldKeys: FIELD_KEYS,
      fieldLabels: { layout: 'Layout', shareImage: 'Share image' },
      blocksField: 'body',
      expectedUpdatedAt: 5,
      present,
      intoCopy,
    },
    attachTo: document.body,
  })
  onTestFinished(() => wrapper.unmount())
  await vi.waitFor(() => expect(document.querySelector('[data-revision="r1"]')).not.toBeNull())
  document.querySelector<HTMLElement>('[data-revision="r1"]')?.click()
  await vi.waitFor(() => expect(document.body.textContent).toContain(action))
  const restore = [...document.querySelectorAll('button')].find(
    (button) => button.textContent?.includes(action) && !button.disabled,
  )
  await vi.waitFor(() => expect(restore).toBeDefined())
  restore?.click()
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain(
      intoCopy ? en['workingCopy.loadRevisionExplainer'] : en['revisions.confirmTitle'],
    ),
  )
  return document.body.textContent ?? ''
}

const occurrences = (text: string, part: string) => text.split(part).length - 1
const confirmButton = () =>
  [...document.querySelectorAll('button')]
    .filter((button) => button.textContent?.includes(en['revisions.restoreAction']))
    .at(-1)

describe('PageHistory loading a version into the editor', () => {
  it('keeps the calm button for a draft version, which takes nothing offline there', async () => {
    serveHistory({ ...SAVED, status: 'draft' })
    await openConfirm({}, [], true)
    const load = [...document.querySelectorAll('button')]
      .filter((button) => button.textContent?.includes(en['workingCopy.loadRevision']))
      .at(-1)
    expect(load?.className).toContain('ui-button--primary')
    expect(load?.className).not.toContain('danger')
  })
})

describe('PageHistory replacing unsaved changes with a version', () => {
  it.each([true, false])(
    'offers to keep editing first and marks the loss in red (into the editor: %s)',
    async (intoCopy) => {
      serveHistory({ ...SAVED, status: 'draft' })
      await openConfirm({}, [], intoCopy, true)
      const action = en[intoCopy ? 'workingCopy.loadRevision' : 'revisions.restoreAction']
      const buttons = [...document.querySelectorAll('button')]
      const keep = buttons.find((button) => button.textContent?.trim() === en['ask.changes.keep'])

      await vi.waitFor(() => expect(document.activeElement).toBe(keep))
      expect(buttons.filter((button) => button.textContent?.includes(action)).at(-1)?.className).toContain(
        'ui-button--danger-primary',
      )
    },
  )
})

describe('PageHistory restore confirmation', () => {
  it('names the people who have the page open', async () => {
    serveHistory({ ...SAVED, title: 'Old title' })
    await openConfirm({}, ['Ada', 'Ben'])
    expect(document.querySelector('.presence-note')?.textContent).toBe('Also being edited by Ada and Ben.')
  })

  it('names nobody while nobody else has the page open', async () => {
    serveHistory({ ...SAVED, title: 'Old title' })
    await openConfirm()
    expect(document.querySelector('.presence-note')).toBeNull()
  })

  it('names the one block the restore shows again and the one it hides, in the singular', async () => {
    const hero = (id: string, heading: string, hidden = false) => ({
      id,
      type: 'hero',
      props: { heading },
      ...(hidden ? { hidden: true } : {}),
    })
    const saved = { ...SAVED, body: [hero('h1', 'Welcome'), hero('h2', 'Old offer', true)] }
    serveHistory({ ...saved, body: [hero('h1', 'Welcome', true), hero('h2', 'Old offer')] })
    await openConfirm({ savedValues: saved })

    const lines = [...document.querySelectorAll('.page-history-consequences > li')]
    const shown = lines.find((line) => line.textContent?.startsWith(en['revisions.consequenceBlockShown']))
    const hidden = lines.find((line) => line.textContent?.startsWith(en['revisions.consequenceBlockHidden']))
    expect(
      [...(shown?.querySelectorAll('.page-history-consequences__blocks li') ?? [])].map((item) => item.textContent),
    ).toEqual(['Hero – Old offer'])
    expect(
      [...(hidden?.querySelectorAll('.page-history-consequences__blocks li') ?? [])].map((item) => item.textContent),
    ).toEqual(['Hero – Welcome'])
  })

  it('names several blocks in the plural, each with its full name', async () => {
    const long = 'Summer party for every tenant of the quarter with a programme on Saturday and Sunday'
    const hero = (id: string, heading: string, hidden = false) => ({
      id,
      type: 'hero',
      props: { heading },
      ...(hidden ? { hidden: true } : {}),
    })
    const saved = { ...SAVED, body: [hero('h1', long, true), hero('h2', 'Old offer', true)] }
    serveHistory({ ...saved, body: [hero('h1', long), hero('h2', 'Old offer')] })
    await openConfirm({ savedValues: saved })

    const lines = [...document.querySelectorAll('.page-history-consequences > li')]
    expect(lines.some((line) => line.textContent?.startsWith(en['revisions.consequenceBlockShown']))).toBe(false)
    const shown = lines.find((line) => line.textContent?.startsWith(en['revisions.consequenceBlocksShown']))
    const items = [...(shown?.querySelectorAll('.page-history-consequences__blocks li') ?? [])]
    expect(items.map((item) => item.textContent)).toEqual([`Hero – ${long}`, 'Hero – Old offer'])
    expect(items.some((item) => item.hasAttribute('title'))).toBe(false)
  })

  it('says what a draft version does to a live page: offline with its files, a moved parent and a field of every language', async () => {
    serveHistory({ ...SAVED, status: 'draft', slug: 'old-team', parent: 'p9', layout: 'wide' })
    const text = await openConfirm()

    expect(text).toContain(en['revisions.consequencesTitle'])
    expect(text).toContain(`${en['revisions.consequenceOffline']} ${en['revisions.consequenceFiles']}`)
    expect(text).toContain(en['revisions.consequenceAddress'].replace('{from}', '/team').replace('{to}', '/old-team'))
    expect(text).toContain(`${en['revisions.consequenceParent']} ${en['revisions.consequenceAllLocales']}`)
    expect(text).toContain(en['revisions.consequenceShared'].replace('{fields}', 'Layout'))
    expect(text).not.toContain(en['revisions.consequenceRedirect'])
    expect(confirmButton()?.className).toContain('ui-button--danger')
  })

  it('promises one redirect, as the last line, for a live page whose address and parent change', async () => {
    serveHistory({ ...SAVED, slug: 'old-team', parent: 'p9' })
    const text = await openConfirm()

    expect(occurrences(text, en['revisions.consequenceRedirect'])).toBe(1)
    const items = [...document.querySelectorAll('.page-history-consequences li')].map((item) => item.textContent)
    expect(items.at(-1)).toBe(en['revisions.consequenceRedirect'])
    expect(confirmButton()?.className).not.toContain('ui-button--danger')
  })

  it('does not claim that nothing is deleted, only that the history keeps every version', async () => {
    serveHistory({ ...SAVED, status: 'draft' })
    const text = await openConfirm()

    expect(text).toContain(en['revisions.confirmBody'])
    expect(en['revisions.confirmBody']).not.toMatch(/Nothing is deleted/)
  })

  it('announces a republish of a live page whose version is live too, and no address change for the start page', async () => {
    serveHistory({ ...SAVED, slug: 'home', title: 'Old title' })
    const text = await openConfirm({ savedValues: { ...SAVED, slug: '' } })

    expect(text).toContain(en['revisions.consequenceRepublish'])
    expect(text).not.toContain(en['revisions.consequenceAddress'].replace(': {from} → {to}', ''))
  })

  it('shows no consequences box when neither the page nor the version is live', async () => {
    serveHistory({ ...SAVED, status: 'draft', title: 'Old title' })
    const text = await openConfirm({ savedValues: { ...SAVED, status: 'draft' } })

    expect(text).not.toContain(en['revisions.consequencesTitle'])
  })

  it('shows a refusal once as a warning, withdraws the promises and disables the restore', async () => {
    serveHistory({ ...SAVED, status: 'draft', slug: 'old-team' })
    unregisterAll.push(
      registerEndpoint('/api/admin/pages/p1/revisions/r1/restore', {
        method: 'POST',
        handler: (event) => {
          setResponseStatus(event, 409)
          const message = '/old-team (de) is taken by pages "Other"'
          return {
            error: `site: ${message}`,
            code: 'CONFLICT',
            retryable: false,
            details: {
              fields: [{ field: 'slug', message, reason: 'taken', path: '/old-team', locale: 'de' }],
              conflicts: [{ path: '/old-team', locale: 'de', type: 'pages', id: 'p2', label: 'Other' }],
            },
          }
        },
      }),
    )
    await openConfirm()
    confirmButton()?.click()
    const taken = en['field.slug.taken']
      .replace('{path}', '/old-team')
      .replace('{locale}', 'DE')
      .replace('{label}', 'Other')
    await vi.waitFor(() => expect(document.body.textContent).toContain(taken))

    const text = document.body.textContent ?? ''
    expect(occurrences(text, taken)).toBe(1)
    expect(text).not.toContain('HTTP 409')
    expect(text).not.toContain(en['revisions.consequencesTitle'])
    expect(document.querySelector('.ui-alert--warning')?.textContent).toContain(taken)
    expect(text).toContain(en['revisions.restoreRefusedTitle'])
    expect(text).not.toContain(en['revisions.confirmBody'])
    await vi.waitFor(() => expect(document.activeElement?.textContent?.trim()).toBe(en['common.close']))
    const dialog = document.activeElement?.closest('[role="dialog"]')
    expect(dialog?.textContent).not.toContain(en['revisions.restoreAction'])
  })

  it('names the way into a row the site refuses by the labels of its fields', async () => {
    const fields = schema.collections.find((entry) => entry.name === 'pages')?.fields
    if (!fields) throw new Error('the schema has no pages')
    const field = (type: string, label: string, rows?: Record<string, SerializedField>): SerializedField =>
      boundaryCast<SerializedField>(
        { type, label, required: false, unique: false, ...(rows ? { options: { fields: rows } } : {}) },
        'json',
      )
    fields.links = field('repeater', 'References', { label: field('text', 'Caption') })
    onTestFinished(() => {
      delete fields.links
    })
    serveHistory({ ...SAVED, status: 'draft', links: [{ label: 'a' }, { label: 'Longer than allowed' }] })
    unregisterAll.push(
      registerEndpoint('/api/admin/pages/p1/revisions/r1/restore', {
        method: 'POST',
        handler: (event) => {
          setResponseStatus(event, 400)
          return {
            error: 'pages.links: invalid',
            code: 'VALIDATION',
            retryable: false,
            step: 'validate.check:pages.links',
            details: { problems: [{ path: '/1/label', message: 'must NOT have more than 12 characters' }] },
          }
        },
      }),
    )
    await openConfirm()
    confirmButton()?.click()

    await vi.waitFor(() =>
      expect(document.querySelector('.ui-alert--warning')?.textContent).toContain('References › Row 2 › Caption:'),
    )
  })

  it('keeps the restore enabled and the consequences shown when only a concurrent claim of the address failed it', async () => {
    serveHistory({ ...SAVED, status: 'draft' })
    unregisterAll.push(
      registerEndpoint('/api/admin/pages/p1/revisions/r1/restore', {
        method: 'POST',
        handler: (event) => {
          setResponseStatus(event, 409)
          return {
            error: 'site: a path was claimed concurrently; save again',
            code: 'CONFLICT',
            retryable: false,
            details: { reason: 'claimed-concurrently' },
          }
        },
      }),
    )
    await openConfirm()
    confirmButton()?.click()
    await vi.waitFor(() => expect(document.body.textContent).toContain(en['revisions.pathClaimed']))

    expect(confirmButton()?.disabled).toBe(false)
    expect(document.body.textContent).toContain(en['revisions.consequencesTitle'])
    expect(document.body.textContent).not.toContain('claimed concurrently')
  })

  it('keeps each path of the address line in one piece', async () => {
    serveHistory({ ...SAVED, slug: 'old-team' })
    await openConfirm()

    expect([...document.querySelectorAll('.page-history-consequences__path')].map((path) => path.textContent)).toEqual([
      '/team',
      '/old-team',
    ])
  })
})

describe('PageHistory for an account that does not see when the entry was last saved', () => {
  it('locks the restore with its reason before anything is asked', async () => {
    serveHistory({ ...SAVED })
    const wrapper = await mountSuspended(PageHistory, {
      props: {
        open: true,
        collection: 'pages',
        id: 'p1',
        locale: 'de',
        canLabel: false,
        canRestore: true,
        dirty: false,
        values: SAVED,
        restoreBaseline: baseline(),
        fieldKeys: FIELD_KEYS,
        fieldLabels: {},
        blocksField: 'body',
        expectedUpdatedAt: null,
      },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(document.querySelector('[data-revision="r1"]')).not.toBeNull())
    document.querySelector<HTMLElement>('[data-revision="r1"]')?.click()
    await vi.waitFor(() => expect(document.body.textContent).toContain(en['error.versionHidden']))
    expect(document.body.textContent).toContain(en['error.versionHidden.fix'])
    expect(confirmButton()?.disabled).toBe(true)
  })
})

describe('PageHistory whose load failed', () => {
  const fail = (failing: () => boolean, answer: unknown) => (event: Parameters<typeof setResponseStatus>[0]) => {
    if (!failing()) return answer
    setResponseStatus(event, 500)
    return { error: 'down', code: 'INTERNAL', retryable: false }
  }

  async function opened() {
    const wrapper = await mountSuspended(PageHistory, {
      props: {
        open: true,
        collection: 'pages',
        id: 'p1',
        locale: 'de',
        canLabel: false,
        canRestore: true,
        dirty: false,
        values: SAVED,
        restoreBaseline: baseline(),
        fieldKeys: FIELD_KEYS,
        fieldLabels: {},
        blocksField: 'body',
        expectedUpdatedAt: 1,
      },
    })
    onTestFinished(() => wrapper.unmount())
    return wrapper
  }

  const retryButton = () =>
    [...document.body.querySelectorAll<HTMLButtonElement>('.ui-alert--error .ui-alert__actions button')].find(
      (button) => button.textContent?.trim() === en['common.retry'],
    )

  it('offers to read the versions again, and shows them once it can', async () => {
    let failing = true
    serveHistory(SAVED)
    unregisterAll.push(
      registerEndpoint('/api/admin/pages/p1/revisions', {
        method: 'GET',
        handler: fail(() => failing, { items: [summary('r2', 2000)], total: 1, head: 'r2' }),
      }),
    )
    await opened()
    await vi.waitFor(() => expect(retryButton()).toBeDefined())

    failing = false
    retryButton()?.click()

    await vi.waitFor(() => expect(document.body.querySelector('.page-history__tree .ui-alert--error')).toBeNull())
    await vi.waitFor(() => expect(document.body.querySelector('.history-details__title')).not.toBeNull())
  })

  it('offers to read the compared version again, and compares once it can', async () => {
    let failing = true
    serveHistory(SAVED)
    unregisterAll.push(
      registerEndpoint('/api/admin/pages/p1/revisions/r1', {
        method: 'GET',
        handler: fail(() => failing, { ...summary('r1', 1000), snapshot: SAVED }),
      }),
    )
    const wrapper = await opened()
    await vi.waitFor(() => expect(document.body.querySelector('.history-details__title')).not.toBeNull())
    boundaryCast<ComponentPublicInstance>(wrapper.findComponent(PageHistoryDetails).vm, 'host').$emit('compareTo', 'r1')
    await vi.waitFor(() => expect(retryButton()).toBeDefined())

    failing = false
    retryButton()?.focus()
    retryButton()?.click()

    await vi.waitFor(() => expect(document.body.querySelector('.history-details .ui-alert--error')).toBeNull())
    await vi.waitFor(() => expect(document.activeElement?.classList.contains('history-details__title')).toBe(true))
  })

  it.each([
    ['the versions', '/api/admin/pages/p1/revisions', false],
    ['the selected version', '/api/admin/pages/p1/revisions/r2', false],
    ['the compared version', '/api/admin/pages/p1/revisions/r1', true],
  ])('keeps the focus on the retry button when %s cannot be read a second time', async (_name, path, compares) => {
    let asked = 0
    serveHistory(SAVED)
    unregisterAll.push(
      registerEndpoint(path, {
        method: 'GET',
        handler: (event) => {
          asked += 1
          return fail(() => true, null)(event)
        },
      }),
    )
    const wrapper = await opened()
    if (compares) {
      await vi.waitFor(() => expect(document.body.querySelector('.history-details__title')).not.toBeNull())
      boundaryCast<ComponentPublicInstance>(wrapper.findComponent(PageHistoryDetails).vm, 'host').$emit(
        'compareTo',
        'r1',
      )
    }
    await vi.waitFor(() => expect(retryButton()).toBeDefined())
    const retry = retryButton()

    retry?.focus()
    retry?.click()

    await vi.waitFor(() => expect(asked).toBe(2))
    await vi.waitFor(() => expect(retry?.getAttribute('aria-disabled')).toBeNull())
    expect(document.activeElement).toBe(retry)
  })

  it.each([
    ['the versions', '/api/admin/pages/p1/revisions', false],
    ['the selected version', '/api/admin/pages/p1/revisions/r2', false],
    ['the compared version', '/api/admin/pages/p1/revisions/r1', true],
  ])('keeps the English text of the server from an editor when %s cannot be read', async (_name, path, compares) => {
    serveHistory(SAVED)
    unregisterAll.push(
      registerEndpoint(path, {
        method: 'GET',
        handler: (event) => {
          setResponseStatus(event, 400)
          return { error: 'revisions/default: cursor is not a number', code: 'VALIDATION', retryable: false }
        },
      }),
    )
    const wrapper = await opened()
    if (compares) {
      await vi.waitFor(() => expect(document.body.querySelector('.history-details__title')).not.toBeNull())
      boundaryCast<ComponentPublicInstance>(wrapper.findComponent(PageHistoryDetails).vm, 'host').$emit(
        'compareTo',
        'r1',
      )
    }

    await vi.waitFor(() =>
      expect(document.body.querySelector('.ui-alert--error')?.textContent).toContain(en['reason.details.editor']),
    )
    expect(document.body.textContent).not.toContain('cursor is not a number')
  })
})
