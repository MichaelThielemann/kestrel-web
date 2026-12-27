import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { createError, getQuery, getRequestHeader, readBody, setResponseStatus, type H3Event } from 'h3'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { computed, defineComponent, h, nextTick, ref } from 'vue'
import type { VueWrapper } from '@vue/test-utils'
import { boundaryCast } from '#kestrel/cast'
import { en } from '#kestrel-admin/i18n/en'
import type { AdminSchema, MediaItem } from '#kestrel-admin/types/api'
import type { Feature } from '#kestrel/pipelines'
import MediaLibrary from './MediaLibrary.vue'
import MediaTrash from './MediaTrash.vue'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useToast } from '#kestrel-admin/composables/useToast'
import { notifyMediaStateRun } from '#kestrel-admin/composables/useMediaChanges'
import { spyOnTimer } from '../utils/__fixtures__/timers'
import { serveReadablePages } from '../utils/__fixtures__/readable-pages'

const trashCapabilities: AdminSchema['capabilities'] = {
  listMediaFolders: { method: 'GET', path: '/media/folders' },
  listMedia: { method: 'GET', path: '/media' },
  deleteMedia: { method: 'DELETE', path: '/media/:id' },
  deleteMediaFolder: { method: 'DELETE', path: '/media/folders/*path' },
  trashMedia: { method: 'POST', path: '/media/trash' },
  trashMediaFolder: { method: 'POST', path: '/media/trash/folders/*path' },
  restoreMedia: { method: 'POST', path: '/media/trash/restore' },
  listMediaTrash: { method: 'GET', path: '/media/trash' },
}
const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: [],
  capabilities: { ...trashCapabilities },
  mediaTrash: true,
}
mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

function media(id: string, filename: string): MediaItem {
  return {
    id,
    filename,
    folder: '',
    contentType: 'image/jpeg',
    size: 10,
    path: `/media/${id}/${filename}`,
    available: true,
    createdAt: 1,
    updatedAt: 1,
    provenance: { origin: 'human' },
    textOrigin: { alt: null, description: null, title: null },
    width: null,
    height: null,
    alt: null,
    title: null,
    description: null,
    variants: [],
    variantCounts: { done: 0, pending: 0, error: 0, failed: 0 },
    focus: null,
    framing: { focus: null, crops: {}, width: null, height: null, ratios: [] },
  }
}

const text = (key: keyof typeof en, params: Record<string, string | number> = {}) =>
  Object.entries(params).reduce<string>((s, [k, v]) => s.replace(`{${k}}`, String(v)), en[key])

const unregisterAll: (() => void)[] = []
const trashed = new Set<string>()
const posted: { path: string; body: unknown }[] = []
let folderList: string[] = []

function serve(
  files: MediaItem[],
  answer: (ids: string[]) => {
    ids: string[]
    skipped: { id: string; reason: string }[]
    failed?: { id: string; message: string }[]
    copyFailed?: { id: string; message: string }[]
  } = (ids) => ({ ids, skipped: [] }),
) {
  unregisterAll.push(
    registerEndpoint('/api/media/folders', {
      method: 'GET',
      handler: () => folderList.map((folder) => ({ folder, count: 0 })),
    }),
  )
  unregisterAll.push(
    registerEndpoint('/api/media', {
      method: 'GET',
      handler: (event) => {
        const query = getQuery(event)
        const live = files.filter((f) => !trashed.has(f.id))
        const items =
          typeof query.ids === 'string' ? live.filter((f) => String(query.ids).split(',').includes(f.id)) : live
        return { items, total: items.length }
      },
    }),
  )
  unregisterAll.push(
    registerEndpoint('/api/media/trash', {
      method: 'GET',
      handler: () => ({ items: [], total: trashed.size }),
    }),
  )
  unregisterAll.push(
    registerEndpoint('/api/media/trash', {
      method: 'POST',
      handler: async (event) => {
        const body = boundaryCast<{ ids: string[] }>(await readBody(event), 'json')
        posted.push({ path: '/media/trash', body })
        const res = answer(body.ids)
        for (const id of res.ids) trashed.add(id)
        return { ...res, unchanged: [], trashVersions: {} }
      },
    }),
  )
  unregisterAll.push(
    registerEndpoint('/api/media/trash/restore', {
      method: 'POST',
      handler: async (event) => {
        const body = boundaryCast<{ ids: string[] }>(await readBody(event), 'json')
        posted.push({ path: '/media/trash/restore', body })
        for (const id of body.ids) trashed.delete(id)
        return { ids: body.ids, skipped: [], renamed: [], unchanged: [], trashVersions: {} }
      },
    }),
  )
}

const sentIds: Record<string, string> = {}

function failFolderTrash(path: string) {
  folderList = [...folderList, path]
  unregisterAll.push(
    registerEndpoint(`/api/media/trash/folders/${path}`, {
      method: 'POST',
      handler: (event) => {
        posted.push({ path: `/media/trash/folders/${path}`, body: null })
        sentIds[path] = getRequestHeader(event, 'x-request-id') ?? ''
        throw createError({ statusCode: 500, statusMessage: 'disk full' })
      },
    }),
  )
}

beforeEach(async () => {
  trashed.clear()
  folderList = []
  posted.length = 0
  useToast().clear()
  schema.capabilities = { ...trashCapabilities }
  schema.features = []
  schema.mediaTrash = true
  unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
  unregisterAll.push(registerEndpoint('/api/limits', { method: 'GET', handler: () => ({ maxUploadBytes: null }) }))
  await useSchema().load()
})

afterEach(() => {
  unregisterAll.splice(0).forEach((unregister) => unregister())
})

async function mountLibrary(props: Record<string, unknown> = {}) {
  const wrapper = await mountSuspended(MediaLibrary, { props, attachTo: document.body })
  onTestFinished(() => wrapper.unmount())
  return wrapper
}

async function select(wrapper: VueWrapper, name: string) {
  const box = wrapper
    .findAll<HTMLInputElement>('input[type="checkbox"]')
    .find((b) => b.attributes('aria-label') === text('media.selection.selectItem', { name }))
  if (!box) throw new Error(`expected a checkbox for ${name}`)
  await box.setValue(true)
}

function barButton(wrapper: VueWrapper, label: string) {
  return wrapper.findAll('[data-test="media-selection-bar"] button').find((b) => b.text() === label)
}

const dialog = () => document.body.querySelector('.ui-dialog__content')
const dialogButton = (label: string) =>
  Array.from(document.body.querySelectorAll<HTMLButtonElement>('.ui-dialog__content button')).find(
    (b) => b.textContent?.trim() === label,
  )

describe('MediaLibrary with the trash', () => {
  it('moves the selection to the trash without a dialog and offers undo, which restores the same ids', async () => {
    serve([media('f1', 'a.jpg'), media('f2', 'b.jpg'), media('f3', 'c.jpg')])
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f3"]').exists()).toBe(true))

    await select(wrapper, 'a.jpg')
    await select(wrapper, 'b.jpg')
    const delays = spyOnTimer('setTimeout')
    await barButton(wrapper, en['media.selection.delete'])?.trigger('click')

    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(false))
    expect(posted).toEqual([{ path: '/media/trash', body: { ids: ['f1', 'f2'] } }])
    expect(dialog()).toBeNull()
    const toast = useToast().items.find((item) => item.message === text('media.trash.movedPlural', { n: 2 }))
    expect(toast?.action?.label).toBe(en['media.trash.undo'])
    expect(delays()).toContain(8000)
    await vi.waitFor(() =>
      expect(wrapper.find('[data-test="media-trash-entry"]').text()).toBe(text('media.trash.entry', { n: 2 })),
    )

    void toast?.action?.run()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(true))
    expect(posted[1]).toEqual({ path: '/media/trash/restore', body: { ids: ['f1', 'f2'] } })
  })

  it('keeps a file the store could not move in the library and says so, while the others move with an undo', async () => {
    serve([media('f1', 'a.jpg'), media('f2', 'b.jpg')], () => ({
      ids: ['f1'],
      skipped: [],
      failed: [{ id: 'f2', message: 'store refused' }],
    }))
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f2"]').exists()).toBe(true))

    await select(wrapper, 'a.jpg')
    await select(wrapper, 'b.jpg')
    await barButton(wrapper, en['media.selection.delete'])?.trigger('click')

    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(false))
    expect(wrapper.find('[data-test="file-f2"]').exists()).toBe(true)
    await vi.waitFor(() => expect(dialog()?.textContent).toContain('b.jpg'))
    expect(dialog()?.querySelector('.media-remove__problems')?.textContent).toContain(en['media.remove.failed'])
    expect(dialog()?.textContent).toContain(en['media.failureReason.generic'])
    expect(dialog()?.textContent).not.toContain('store refused')
    expect(wrapper.find('[data-test="media-trash-entry"]').text()).toBe(text('media.trash.entry', { n: 1 }))
    expect(wrapper.findAll('[data-test^="file-f"]')).toHaveLength(1)
  })

  it('reports a failed file in the dialog while another file moved with a public copy left behind', async () => {
    serve([media('f1', 'a.jpg'), media('f2', 'b.jpg'), media('f3', 'c.jpg')], () => ({
      ids: ['f1'],
      skipped: [],
      failed: [{ id: 'f2', message: 'store refused' }],
      copyFailed: [{ id: 'f3', message: 'copy stayed' }],
    }))
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f3"]').exists()).toBe(true))

    await select(wrapper, 'a.jpg')
    await select(wrapper, 'b.jpg')
    await select(wrapper, 'c.jpg')
    await barButton(wrapper, en['media.selection.delete'])?.trigger('click')

    await vi.waitFor(() => expect(dialog()?.textContent).toContain(en['media.failureReason.generic']))
    await new Promise((resolve) => setTimeout(resolve, 400))
    expect(dialog()?.textContent).toContain(en['media.failureReason.generic'])
    expect(useToast().items.some((item) => item.action?.label === en['media.trash.copyRetry'])).toBe(true)
  })

  it('counts a file whose public copy stayed as moved, offers the undo, and removes the copy when the toast is retried', async () => {
    let broken = true
    serve([media('f1', 'a.jpg')], (ids) => {
      const copyFailed = broken ? [{ id: 'f1', message: 'copy stayed' }] : []
      broken = false
      return { ids, skipped: [], ...(copyFailed.length ? { copyFailed } : {}) }
    })
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(true))

    await select(wrapper, 'a.jpg')
    const delays = spyOnTimer('setTimeout')
    await barButton(wrapper, en['media.selection.delete'])?.trigger('click')

    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(false))
    const moved = useToast().items.find((item) => item.message === en['media.trash.moved'])
    expect(moved?.action?.label).toBe(en['media.trash.undo'])
    const retry = useToast().items.find((item) => item.action?.label === en['media.trash.copyRetry'])
    expect(JSON.stringify(retry?.message)).toContain('a.jpg')
    expect(delays().filter((delay) => delay === 8000)).toHaveLength(1)

    void retry?.action?.run()
    await vi.waitFor(() => expect(posted.filter((p) => p.path === '/media/trash')).toHaveLength(2))
    expect(posted[1]).toEqual({ path: '/media/trash', body: { ids: ['f1'] } })
    await vi.waitFor(() =>
      expect(useToast().items.some((item) => item.message === en['media.trash.copyDone'])).toBe(true),
    )
  })

  it('offers no undo to a role that may not restore', async () => {
    delete schema.capabilities.restoreMedia
    serve([media('f1', 'a.jpg')])
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(true))

    await select(wrapper, 'a.jpg')
    await barButton(wrapper, en['media.selection.delete'])?.trigger('click')

    await vi.waitFor(() => expect(useToast().items.some((item) => item.message === en['media.trash.moved'])).toBe(true))
    expect(useToast().items.find((item) => item.message === en['media.trash.moved'])?.action).toBeUndefined()
  })

  it('warns before trashing a file a page uses, names the page, and trashes only after the confirmation', async () => {
    onTestFinished(serveReadablePages(schema, 'p1', 'p2'))
    schema.features = ['references' satisfies Feature]
    schema.capabilities.mediaReferrersMany = { method: 'GET', path: '/admin/references/to/media' }
    unregisterAll.push(
      registerEndpoint('/api/admin/references/to/media', {
        method: 'GET',
        handler: () => ({ referrers: { f1: [{ type: 'pages', fields: ['hero'], id: 'p1' }] } }),
      }),
    )
    serve([media('f1', 'a.jpg'), media('f2', 'b.jpg')])
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f2"]').exists()).toBe(true))

    await select(wrapper, 'a.jpg')
    await barButton(wrapper, en['media.selection.delete'])?.trigger('click')

    await vi.waitFor(() =>
      expect(dialog()?.querySelector('.media-removal-list__used')?.textContent).toContain(en['media.remove.usedOn']),
    )
    expect(dialog()?.querySelector('.media-removal-list__used a')?.getAttribute('href')).toBe('/admin/pages/p1')
    expect(posted).toEqual([])
    await vi.waitFor(() => expect(document.activeElement?.textContent?.trim()).toBe(en['common.cancel']))

    expect(dialog()?.querySelector('.ui-dialog__title')?.textContent?.trim()).toBe(
      text('media.remove.title.named', { name: 'a.jpg' }),
    )
    expect(dialog()?.querySelector('[data-test="remove-confirm"]')?.textContent?.trim()).toBe(
      en['media.selection.delete'],
    )
    dialogButton(en['media.remove.confirm.trash'])?.click()
    await vi.waitFor(() => expect(posted).toEqual([{ path: '/media/trash', body: { ids: ['f1'] } }]))
    await vi.waitFor(() => expect(dialog()).toBeNull())
  })

  it('moves to the trash while the server cannot say what uses the file, and says only that', async () => {
    schema.features = ['references' satisfies Feature]
    schema.capabilities.mediaReferrersMany = { method: 'GET', path: '/admin/references/to/media' }
    unregisterAll.push(
      registerEndpoint('/api/admin/references/to/media', {
        method: 'GET',
        handler: (event) => {
          setResponseStatus(event, 503)
          return {
            error: 'the reference index cannot be read',
            code: 'TRANSIENT',
            retryable: true,
            details: { reason: 'reference-index-building', done: 1, total: 2, retryAfterSeconds: 60 },
          }
        },
      }),
    )
    serve([media('f1', 'a.jpg')])
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(true))

    await select(wrapper, 'a.jpg')
    await barButton(wrapper, en['media.selection.delete'])?.trigger('click')

    await vi.waitFor(() => expect(dialog()?.textContent).toContain(en['media.remove.unverified']))
    expect(dialog()?.textContent).not.toContain(en['pause.indexBuilding'])
    expect(dialog()?.querySelector('[data-test="remove-confirm"]')?.getAttribute('aria-disabled')).toBeNull()
    dialogButton(en['media.remove.confirm.trash'])?.click()
    await vi.waitFor(() => expect(posted).toEqual([{ path: '/media/trash', body: { ids: ['f1'] } }]))
  })

  it('asks first when references are tracked but this role may not look them up', async () => {
    schema.features = ['references' satisfies Feature]
    serve([media('f1', 'a.jpg')])
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(true))

    await select(wrapper, 'a.jpg')
    await barButton(wrapper, en['media.selection.delete'])?.trigger('click')

    await vi.waitFor(() => expect(dialog()?.textContent).toContain(en['media.remove.unverified']))
    expect(posted).toEqual([])
  })

  it('names the HTTP status and the error id of a reference check that failed before the move', async () => {
    schema.features = ['references' satisfies Feature]
    schema.capabilities.mediaReferrersMany = { method: 'GET', path: '/admin/references/to/media' }
    const sent: string[] = []
    unregisterAll.push(
      registerEndpoint('/api/admin/references/to/media', {
        method: 'GET',
        handler: (event) => {
          sent.push(getRequestHeader(event, 'x-request-id') ?? '')
          throw createError({ statusCode: 502, statusMessage: 'bad gateway' })
        },
      }),
    )
    serve([media('f1', 'a.jpg')])
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(true))

    await select(wrapper, 'a.jpg')
    await barButton(wrapper, en['media.selection.delete'])?.trigger('click')

    await vi.waitFor(() =>
      expect(dialog()?.querySelector('.ui-alert')?.textContent).toContain(
        en['media.remove.unverified'].replace(/\.$/, ''),
      ),
    )
    const shown = dialog()?.querySelector('.ui-alert')?.textContent ?? ''
    expect(sent.some((id) => shown.includes(text('error.idSegment', { id })))).toBe(true)
    expect(posted).toEqual([])
  })

  it('names what failed in a final delete without the trash, with the cause, the fix and the error id', async () => {
    schema.mediaTrash = false
    let sent = ''
    unregisterAll.push(
      registerEndpoint('/api/media/f1', {
        method: 'DELETE',
        handler: (event) => {
          sent = getRequestHeader(event, 'x-request-id') ?? ''
          throw createError({ statusCode: 500, statusMessage: 'down' })
        },
      }),
    )
    serve([media('f1', 'a.jpg')])
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(true))

    await select(wrapper, 'a.jpg')
    await barButton(wrapper, en['media.selection.delete'])?.trigger('click')
    await vi.waitFor(() => expect(dialogButton(en['trash.purge'])).toBeDefined())
    dialogButton(en['trash.purge'])?.click()

    await vi.waitFor(() =>
      expect(dialog()?.querySelector('.media-remove__problems')?.textContent).toContain(
        `${en['reason.serverError']}${en['fix.label']}: ${en['reason.details.editor']}${text('error.idSegment', { id: sent })}`,
      ),
    )
  })

  const timedOut = {
    method: 'POST',
    handler: (event: H3Event) => {
      setResponseStatus(event, 504)
      return '<html>Gateway Time-out</html>'
    },
  } as const

  it('does not say that nothing went to the trash where a proxy timed out', async () => {
    serve([media('f1', 'a.jpg')])
    unregisterAll.push(registerEndpoint('/api/media/trash', timedOut))
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(true))

    await select(wrapper, 'a.jpg')
    await barButton(wrapper, en['media.selection.delete'])?.trigger('click')

    await vi.waitFor(() => expect(dialog()?.querySelector('.media-remove__problems')?.textContent).toContain('a.jpg'))
    expect(dialog()?.textContent).toContain(en['media.remove.title.partlyMoved'])
    expect(dialog()?.textContent).not.toContain(en['media.remove.title.none'])
  })

  it('does not say that no file was deleted where a proxy timed out on a delete without the trash', async () => {
    schema.mediaTrash = false
    unregisterAll.push(registerEndpoint('/api/media/f1', { ...timedOut, method: 'DELETE' }))
    serve([media('f1', 'a.jpg')])
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(true))

    await select(wrapper, 'a.jpg')
    await barButton(wrapper, en['media.selection.delete'])?.trigger('click')
    await vi.waitFor(() => expect(dialogButton(en['trash.purge'])).toBeDefined())
    dialogButton(en['trash.purge'])?.click()

    await vi.waitFor(() => expect(dialog()?.querySelector('.media-remove__problems')?.textContent).toContain('a.jpg'))
    expect(dialog()?.textContent).toContain(en['media.remove.title.partlyMoved'])
    expect(dialog()?.textContent).not.toContain(en['media.remove.title.none'])
  })

  it('lists an item whose move failed and keeps it selected while the rest leaves', async () => {
    serve([media('f1', 'a.jpg'), media('f2', 'b.jpg')])
    failFolderTrash('drafts')
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="folder-drafts"]').exists()).toBe(true))
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f2"]').exists()).toBe(true))

    await select(wrapper, 'drafts')
    await select(wrapper, 'a.jpg')
    await barButton(wrapper, en['media.selection.delete'])?.trigger('click')

    await vi.waitFor(() => expect(dialog()?.textContent).toContain(en['media.remove.title.partlyMoved']))
    expect(dialog()?.textContent).toContain('drafts')
    expect(dialog()?.textContent).toContain(en['media.remove.failed'])
    expect(sentIds.drafts).toMatch(/^[0-9a-f]{12}$/)
    expect(dialog()?.querySelector('.media-remove__problems')?.textContent).toContain(
      `${en['reason.serverError']}${en['fix.label']}: ${en['reason.details.editor']}${text('error.idSegment', { id: sentIds.drafts ?? '' })}`,
    )
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(false))
    expect(wrapper.get('[data-test="folder-drafts"]').attributes('aria-pressed')).toBe('true')
  })

  it('treats an item gone before the move as removed and opens no report for it', async () => {
    serve([media('f1', 'a.jpg'), media('f2', 'b.jpg')], (ids) => {
      trashed.add('f2')
      return { ids: ids.filter((id) => id !== 'f2'), skipped: [{ id: 'f2', reason: 'not_found' }] }
    })
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f2"]').exists()).toBe(true))

    await select(wrapper, 'a.jpg')
    await select(wrapper, 'b.jpg')
    await barButton(wrapper, en['media.selection.delete'])?.trigger('click')

    await vi.waitFor(() =>
      expect(useToast().items.find((item) => item.message === en['media.trash.moved'])?.action).toBeDefined(),
    )
    expect(dialog()).toBeNull()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f2"]').exists()).toBe(false))
  })

  it('names an item already gone without calling it kept when the report opens for another one', async () => {
    serve([media('f1', 'a.jpg'), media('f2', 'b.jpg')], (ids) => ({
      ids: ids.filter((id) => id !== 'f2'),
      skipped: [{ id: 'f2', reason: 'not_found' }],
    }))
    failFolderTrash('drafts')
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="folder-drafts"]').exists()).toBe(true))
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f2"]').exists()).toBe(true))

    await select(wrapper, 'drafts')
    await select(wrapper, 'b.jpg')
    await barButton(wrapper, en['media.selection.delete'])?.trigger('click')

    await vi.waitFor(() => expect(dialog()?.textContent).toContain(en['media.remove.title.none']))
    expect(dialog()?.textContent).toContain(en['media.trash.reason.notFound'])
    expect(dialog()?.textContent).not.toContain(en['media.remove.kept'])
  })

  it('offers the undo inside the result dialog and hands it to a toast once the dialog closes', async () => {
    serve([media('f1', 'a.jpg'), media('f2', 'b.jpg')])
    failFolderTrash('drafts')
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="folder-drafts"]').exists()).toBe(true))
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f2"]').exists()).toBe(true))

    await select(wrapper, 'drafts')
    await select(wrapper, 'a.jpg')
    await barButton(wrapper, en['media.selection.delete'])?.trigger('click')

    await vi.waitFor(() => expect(dialog()?.textContent).toContain(en['media.remove.title.partlyMoved']))
    expect(dialog()?.textContent).toContain(en['media.trash.moved'])
    expect(dialogButton(en['media.trash.undo'])).toBeDefined()
    expect(useToast().items.some((item) => item.action)).toBe(false)

    dialogButton(en['media.remove.close'])?.click()
    await vi.waitFor(() => expect(dialog()).toBeNull())
    const toast = useToast().items.find((item) => item.message === en['media.trash.moved'])
    expect(toast?.action?.label).toBe(en['media.trash.undo'])
  })

  it('undoes from inside the result dialog, which closes it', async () => {
    serve([media('f1', 'a.jpg'), media('f2', 'b.jpg')])
    failFolderTrash('drafts')
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="folder-drafts"]').exists()).toBe(true))
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f2"]').exists()).toBe(true))
    await select(wrapper, 'drafts')
    await select(wrapper, 'a.jpg')
    await barButton(wrapper, en['media.selection.delete'])?.trigger('click')
    await vi.waitFor(() => expect(dialogButton(en['media.trash.undo'])).toBeDefined())

    dialogButton(en['media.trash.undo'])?.click()

    await vi.waitFor(() => expect(dialog()).toBeNull())
    await vi.waitFor(() => expect(posted.at(-1)).toEqual({ path: '/media/trash/restore', body: { ids: ['f1'] } }))
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(true))
    expect(useToast().items.some((item) => item.message === en['media.trash.moved'])).toBe(false)
  })

  it('moves focus to the undo and announces the outcome once a run in the open dialog ends with something to report', async () => {
    schema.features = ['references' satisfies Feature]
    schema.capabilities.mediaReferrersMany = { method: 'GET', path: '/admin/references/to/media' }
    unregisterAll.push(
      registerEndpoint('/api/admin/references/to/media', {
        method: 'GET',
        handler: () => ({ referrers: { f1: [{ type: 'pages', fields: ['hero'], id: 'p1' }] } }),
      }),
    )
    serve([media('f1', 'a.jpg'), media('f2', 'b.jpg')])
    failFolderTrash('drafts')
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="folder-drafts"]').exists()).toBe(true))
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f2"]').exists()).toBe(true))

    await select(wrapper, 'drafts')
    await select(wrapper, 'a.jpg')
    await barButton(wrapper, en['media.selection.delete'])?.trigger('click')
    await vi.waitFor(() => expect(document.activeElement?.textContent?.trim()).toBe(en['common.cancel']))

    dialogButton('Delete 1 file and 1 folder')?.click()

    await vi.waitFor(() => expect(dialog()?.textContent).toContain(en['media.remove.title.partlyMoved']))
    await vi.waitFor(() => expect(document.activeElement).toBe(dialogButton(en['media.trash.undo'])))
    const status = dialog()?.querySelector('[role="status"]')?.textContent ?? ''
    expect(status).toContain(en['media.remove.title.partlyMoved'])
    expect(status).toContain(en['media.trash.moved'])
  })

  it('hides Delete from a role that may delete for good but not move to the trash', async () => {
    schema.capabilities = { ...trashCapabilities }
    delete schema.capabilities.trashMedia
    delete schema.capabilities.trashMediaFolder
    serve([media('f1', 'a.jpg')])
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(true))

    await select(wrapper, 'a.jpg')
    expect(barButton(wrapper, en['media.selection.delete'])).toBeUndefined()
  })

  it('moves to the trash for a role that may trash but not delete for good', async () => {
    schema.capabilities = { ...trashCapabilities }
    delete schema.capabilities.deleteMedia
    delete schema.capabilities.deleteMediaFolder
    serve([media('f1', 'a.jpg')])
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(true))

    await select(wrapper, 'a.jpg')
    await barButton(wrapper, en['media.selection.delete'])?.trigger('click')
    await vi.waitFor(() => expect(posted).toEqual([{ path: '/media/trash', body: { ids: ['f1'] } }]))
  })

  it('drops a trashed pick so it is never confirmed into the field', async () => {
    serve([media('f1', 'a.jpg'), media('f2', 'b.jpg')])
    const wrapper = await mountLibrary({ pick: true, multiple: true })
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f2"]').exists()).toBe(true))

    await wrapper.get('[data-test="file-f1"]').trigger('click')
    await barButton(wrapper, en['media.selection.delete'])?.trigger('click')
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(false))

    await wrapper.get('[data-test="file-f2"]').trigger('click')
    const use = wrapper.findAll('.media-pick-bar button').find((b) => b.text() === en['media.useSelected'])
    await use?.trigger('click')
    await vi.waitFor(() => expect(wrapper.emitted('confirm')).toEqual([[['f2']]]))
  })

  it('gives every tile of a single pick a "…" menu with only the delete entry and no checkbox', async () => {
    serve([media('f1', 'a.jpg')])
    const wrapper = await mountLibrary({ pick: true })
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(true))

    expect(wrapper.find('input[type="checkbox"]').exists()).toBe(false)
    const trigger = wrapper.find(`button[aria-label="${text('media.menu.more', { name: 'a.jpg' })}"]`)
    expect(trigger.exists()).toBe(true)
    expect(wrapper.find('[data-test="media-trash-entry"]').exists()).toBe(false)
  })
})

describe('MediaLibrary and the trash view switching', () => {
  it('puts focus on the trash heading after the trash entry was pressed, and on the library after the way back', async () => {
    serve([media('f1', 'a.jpg')])
    trashed.add('f0')
    const showTrash = ref(false)
    const Host = defineComponent({ setup: () => () => (showTrash.value ? h(MediaTrash) : h(MediaLibrary)) })
    const wrapper = await mountSuspended(Host, { attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(wrapper.find('[data-test="media-trash-entry"]').exists()).toBe(true))

    boundaryCast<HTMLElement>(wrapper.get('[data-test="media-trash-entry"]').element, 'dom').focus()
    showTrash.value = true
    await nextTick()
    await vi.waitFor(() => expect(document.activeElement?.textContent).toBe(en['media.trash.title']))

    boundaryCast<HTMLElement>(wrapper.get('.record-title__back').element, 'dom').focus()
    showTrash.value = false
    await nextTick()
    await vi.waitFor(() => expect(document.activeElement?.classList.contains('media-library')).toBe(true))
  })

  it('leaves focus alone when a view mounts without the other one handing over', async () => {
    serve([media('f1', 'a.jpg')])
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    const trashView = await mountSuspended(MediaTrash, { attachTo: document.body })
    onTestFinished(() => trashView.unmount())
    await vi.waitFor(() => expect(trashView.text()).toContain(en['media.trash.empty']))
    expect(document.activeElement).toBe(document.body)
  })
})

describe('MediaLibrary copy retry offer', () => {
  const retryToasts = () => useToast().items.filter((item) => item.action?.label === en['media.trash.copyRetry'])
  const toastText = () => JSON.stringify(retryToasts().map((item) => item.message))
  const trashPosts = () => posted.filter((p) => p.path === '/media/trash')

  async function trashLeavingCopies(names: string[], props: Record<string, unknown> = {}) {
    let broken = true
    serve(
      names.map((name, i) => media(`f${i + 1}`, name)),
      (ids) => {
        const copyFailed = broken ? ids.map((id) => ({ id, message: 'copy stayed' })) : []
        broken = false
        return { ids, skipped: [], ...(copyFailed.length ? { copyFailed } : {}) }
      },
    )
    const wrapper = await mountLibrary(props)
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(true))
    if (props.pick) await wrapper.get('[data-test="file-f1"]').trigger('click')
    else for (const name of names) await select(wrapper, name)
    await barButton(wrapper, en['media.selection.delete'])?.trigger('click')
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(false))
    return wrapper
  }

  it('warns, and is withdrawn once the move is undone', async () => {
    const wrapper = await trashLeavingCopies(['a.jpg'])
    await vi.waitFor(() => expect(retryToasts()).toHaveLength(1))
    expect(retryToasts()[0]?.type).toBe('warning')

    void useToast()
      .items.find((item) => item.action?.label === en['media.trash.undo'])
      ?.action?.run()

    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(true))
    expect(retryToasts()).toHaveLength(0)
    expect(trashPosts()).toHaveLength(1)
  })

  it('keeps only the files another run did not cover', async () => {
    await trashLeavingCopies(['a.jpg', 'b.jpg'])
    await vi.waitFor(() => expect(retryToasts()).toHaveLength(1))

    notifyMediaStateRun(['f1'])

    expect(retryToasts()).toHaveLength(1)
    expect(toastText()).toContain('b.jpg')
    expect(toastText()).not.toContain('a.jpg')
    useToast().runAction(retryToasts()[0]?.id ?? 0)
    await vi.waitFor(() => expect(trashPosts()).toHaveLength(2))
    expect(trashPosts()[1]?.body).toEqual({ ids: ['f2'] })
  })

  it('sends nothing when the file is live again without this view having seen why', async () => {
    await trashLeavingCopies(['a.jpg'])
    await vi.waitFor(() => expect(retryToasts()).toHaveLength(1))
    trashed.delete('f1')

    useToast().runAction(retryToasts()[0]?.id ?? 0)

    await vi.waitFor(() =>
      expect(useToast().items.some((item) => item.message === en['media.trash.copyRetryStale'])).toBe(true),
    )
    expect(trashPosts()).toHaveLength(1)
    expect(retryToasts()).toHaveLength(0)
  })

  it('does not restore again a file that went back to the trash', async () => {
    const wrapper = await trashLeavingCopies(['a.jpg'])
    unregisterAll.push(
      registerEndpoint('/api/media/trash/restore', {
        method: 'POST',
        handler: async (event) => {
          const body = boundaryCast<{ ids: string[] }>(await readBody(event), 'json')
          posted.push({ path: '/media/trash/restore', body })
          for (const id of body.ids) trashed.delete(id)
          return {
            ids: body.ids,
            skipped: [],
            renamed: [],
            unchanged: [],
            trashVersions: {},
            copyFailed: body.ids.map((id) => ({ id, message: 'copy stayed' })),
          }
        },
      }),
    )
    await vi.waitFor(() => expect(retryToasts()).toHaveLength(1))
    void useToast()
      .items.find((item) => item.action?.label === en['media.trash.undo'])
      ?.action?.run()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(true))
    await vi.waitFor(() => expect(retryToasts()).toHaveLength(1))
    trashed.add('f1')

    useToast().runAction(retryToasts()[0]?.id ?? 0)

    await vi.waitFor(() =>
      expect(useToast().items.some((item) => item.message === en['media.trash.copyRetryStale'])).toBe(true),
    )
    expect(posted.filter((p) => p.path === '/media/trash/restore')).toHaveLength(1)
  })

  it('says the copy is still open, and offers again, when the retry request fails', async () => {
    await trashLeavingCopies(['a.jpg'])
    await vi.waitFor(() => expect(retryToasts()).toHaveLength(1))
    unregisterAll.push(
      registerEndpoint('/api/media/trash', {
        method: 'POST',
        handler: () => {
          throw createError({ statusCode: 503, statusMessage: 'storage unavailable' })
        },
      }),
    )

    useToast().runAction(retryToasts()[0]?.id ?? 0)

    await vi.waitFor(() => expect(toastText()).toContain(en['media.trash.copyRetryAgain']))
    expect(toastText()).toContain('a.jpg')
    expect(toastText()).not.toContain(en['reason.unknownCause'])
  })

  it('offers both the undo and the retry inside the picker, and drops the retry with the undo', async () => {
    const wrapper = await trashLeavingCopies(['a.jpg'], { pick: true, multiple: true })
    await vi.waitFor(() => expect(wrapper.find('[data-test="media-copy-retry"]').exists()).toBe(true))
    expect(wrapper.find('[data-test="media-undo"]').exists()).toBe(true)
    expect(wrapper.get('.media-undo [role="status"]').text()).toContain(`${en['media.trash.moved']}. `)
    expect(wrapper.get('.media-undo [role="status"]').text()).toContain('a.jpg')
    expect(wrapper.get('.media-undo [role="status"]').text()).toContain(
      en['media.trash.copyStillOnline'].replace('{names}', 'a.jpg'),
    )
    expect(wrapper.find('.media-undo__actions').findAll('button')).toHaveLength(3)

    await wrapper.get('[data-test="media-undo"]').trigger('click')

    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(true))
    expect(wrapper.find('[data-test="media-copy-retry"]').exists()).toBe(false)
  })

  it('keeps the retry inside the picker while the offer to undo is replaced', async () => {
    const wrapper = await trashLeavingCopies(['a.jpg'], { pick: true, multiple: true })
    await vi.waitFor(() => expect(wrapper.find('[data-test="media-copy-retry"]').exists()).toBe(true))

    notifyMediaStateRun(['other'])

    expect(wrapper.find('[data-test="media-copy-retry"]').exists()).toBe(true)
  })

  it('retries the files that still apply and leaves out the one restored elsewhere', async () => {
    await trashLeavingCopies(['a.jpg', 'b.jpg'])
    await vi.waitFor(() => expect(retryToasts()).toHaveLength(1))
    trashed.delete('f1')

    useToast().runAction(retryToasts()[0]?.id ?? 0)

    await vi.waitFor(() => expect(trashPosts()).toHaveLength(2))
    expect(trashPosts()[1]?.body).toEqual({ ids: ['f2'] })
    expect(useToast().items.some((item) => item.message === en['media.trash.copyRetryStale'])).toBe(false)
  })

  it('waits for an undo still in flight before it decides what to send', async () => {
    const wrapper = await trashLeavingCopies(['a.jpg'])
    let answer: () => void = () => undefined
    const gate = new Promise<void>((resolve) => {
      answer = resolve
    })
    unregisterAll.push(
      registerEndpoint('/api/media/trash/restore', {
        method: 'POST',
        handler: async (event) => {
          const body = boundaryCast<{ ids: string[] }>(await readBody(event), 'json')
          await gate
          posted.push({ path: '/media/trash/restore', body })
          for (const id of body.ids) trashed.delete(id)
          return { ids: body.ids, skipped: [], renamed: [], unchanged: [], trashVersions: {} }
        },
      }),
    )
    await vi.waitFor(() => expect(retryToasts()).toHaveLength(1))
    const retry = retryToasts()[0]?.id ?? 0

    void useToast()
      .items.find((item) => item.action?.label === en['media.trash.undo'])
      ?.action?.run()
    useToast().runAction(retry)
    await new Promise((resolve) => setTimeout(resolve, 300))
    expect(trashPosts()).toHaveLength(1)
    answer()

    await vi.waitFor(() =>
      expect(useToast().items.some((item) => item.message === en['media.trash.copyRetryStale'])).toBe(true),
    )
    expect(trashPosts()).toHaveLength(1)
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(true))
  })
})
