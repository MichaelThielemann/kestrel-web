import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h, ref } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema, BulkJob, MediaItem } from '#kestrel-admin/types/api'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import type { ActionDeps } from '../actions/types'
import { en } from '../i18n/en'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import { fixOf, messageOf, type DisplayText } from '../utils/display-text'
import type { LibraryItem } from '../utils/library'
import { clearBulkJobs, useBulkJobs } from './useBulkJobs'
import { onMediaStateRun } from './useMediaChanges'
import { useMediaJobs } from './useMediaJobs'
import { useMediaLibraryDrag } from './useMediaLibraryDrag'
import { useMediaSelection, type MediaSelection } from './useMediaSelection'

const { world } = vi.hoisted(() => ({
  world: { schema: {}, api: (_route: unknown, _options?: unknown): Promise<unknown> => Promise.resolve({}) },
}))
mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => world.schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))
vi.mock('#kestrel-admin/composables/useAdminApi', () => ({
  useAdminApi: () => (route: unknown, options?: unknown) => world.api(route, options),
}))

interface Sent {
  path: string
  body: Record<string, unknown>
}
const sent: Sent[] = []
const running = (over: Partial<BulkJob> = {}): BulkJob => ({
  id: 'j1',
  action: 'move',
  collection: 'media',
  body: { folder: 'reisen' },
  query: {},
  total: 21,
  done: 0,
  failed: 0,
  open: 21,
  retryable: 0,
  state: 'running',
  ...over,
})
let answer: (path: string) => unknown

function schemaWith(over: Partial<AdminSchema> = {}): AdminSchema {
  return boundaryCast<AdminSchema>(
    {
      locales: { all: ['en'], primary: 'en', prefixPrimary: false },
      collections: [],
      features: ['bulk'],
      capabilities: {
        listBulkJobs: { method: 'GET', path: '/admin/bulk-jobs' },
        updateMedia: { method: 'PATCH', path: '/media/:id' },
        renameMediaFolder: { method: 'PATCH', path: '/media/folders/*path' },
      },
      mediaBulk: {
        move: { method: 'POST', path: '/admin/media/bulk/move' },
        delete: { method: 'POST', path: '/admin/media/bulk/delete' },
      },
      ...over,
    },
    'json',
  )
}

beforeEach(() => {
  sent.length = 0
  world.schema = schemaWith()
  answer = (path) => running(path.endsWith('/delete') ? { action: 'delete', body: {} } : {})
  world.api = (route, options) => {
    const { path } = boundaryCast<{ path: string }>(route, 'host')
    const { body = {} } = boundaryCast<{ body?: Record<string, unknown> }>(options ?? {}, 'host')
    sent.push({ path, body })
    return Promise.resolve().then(() => answer(path))
  }
})
let unmount = () => {}
afterEach(() => {
  unmount()
  clearBulkJobs()
})

async function setUp<T>(use: () => T): Promise<T> {
  const held: { value?: T } = {}
  const wrapper = await mountSuspended(
    defineComponent({
      setup() {
        held.value = use()
        return () => h('div')
      },
    }),
  )
  unmount = () => wrapper.unmount()
  if (held.value === undefined) throw new Error('not set up')
  return held.value
}

const files = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: `f${i}`, filename: `bild-${i}.jpg`, updatedAt: 100 + i }))

describe('moving more than 20 files', () => {
  it('starts one job with the version each was listed with and the folder', async () => {
    const jobs = await setUp(useMediaJobs)
    expect(await jobs.move(files(21), 'reisen')).toBe(true)
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({
      path: '/admin/media/bulk/move',
      body: {
        selection: { kind: 'entries', entries: files(21).map(({ id, updatedAt }) => ({ id, updatedAt })) },
        body: { folder: 'reisen' },
      },
    })
  })

  it('keeps the file names for the result', async () => {
    const held = await setUp(() => ({ media: useMediaJobs(), jobs: useBulkJobs() }))
    await held.media.move(files(21), 'reisen')
    expect(held.jobs.origin('j1')?.names).toMatchObject({ f0: 'bild-0.jpg', f20: 'bild-20.jpg' })
  })

  it('stays in the browser up to 20 files, without the route, and for a file whose version is not known', async () => {
    const jobs = await setUp(useMediaJobs)
    expect(jobs.move(files(20), 'reisen')).toBeNull()
    expect(jobs.move([...files(20), { id: 'x', filename: 'x.jpg' }], 'reisen')).toBeNull()
    world.schema = schemaWith({ mediaBulk: undefined })
    expect((await setUp(useMediaJobs)).move(files(21), 'reisen')).toBeNull()
    expect(sent).toEqual([])
  })

  it('says why the server did not start it', async () => {
    const jobs = await setUp(useMediaJobs)
    answer = () => {
      throw new ApiError(409, 'raw', 'CONFLICT', false, undefined, 'bulk.start', { reason: 'too-many-jobs' })
    }
    expect(await jobs.move(files(21), 'reisen')).toBe(false)
    expect(messageOf(jobs.failure.value?.text ?? '')).toContain(en['reason.bulk.too-many-jobs'])
    expect(fixOf(jobs.failure.value?.text ?? '')).toBe(en['reason.bulk.too-many-jobs.fix'])
  })
})

describe('deleting more than 20 files for good', () => {
  it('starts one job with the ids alone and tells that what was offered for them is outdated', async () => {
    const outdated: string[] = []
    const jobs = await setUp(() => {
      onMediaStateRun((ids) => outdated.push(...ids))
      return useMediaJobs()
    })
    expect(await jobs.purge(files(21))).toBe(true)
    expect(sent[0]).toMatchObject({
      path: '/admin/media/bulk/delete',
      body: { selection: { kind: 'entries', entries: files(21).map(({ id }) => ({ id })) } },
    })
    expect(outdated).toHaveLength(21)
  })

  it('stays in the browser up to 20 files and without the route', async () => {
    const jobs = await setUp(useMediaJobs)
    expect(jobs.purge(files(20))).toBeNull()
    world.schema = schemaWith({ mediaBulk: { move: { method: 'POST', path: '/admin/media/bulk/move' } } })
    expect((await setUp(useMediaJobs)).purge(files(21))).toBeNull()
  })
})

describe('dropping a selection on a folder', () => {
  const toasts = {
    error: vi.fn<(text: DisplayText) => void>(),
    warning: vi.fn<(text: DisplayText) => void>(),
    success: vi.fn(),
    info: vi.fn(),
  }
  const cleared = vi.fn()
  const busy = ref(false)

  async function drop(dragged: LibraryItem[], dest: string, selection?: MediaSelection) {
    toasts.error.mockClear()
    toasts.warning.mockClear()
    cleared.mockClear()
    const drag = await setUp(() =>
      useMediaLibraryDrag({
        deps: boundaryCast<ActionDeps>(
          {
            api: (route: unknown, options?: unknown) => world.api(route, options),
            t: catalogTranslate('en'),
            toast: toasts,
            capabilities: {
              route: (name: string, params?: { id?: string; path?: string }) => ({
                method: 'PATCH',
                path: `${name}/${params?.id ?? params?.path ?? ''}`,
              }),
            },
          },
          'host',
        ),
        ops: {
          setBusy: (on) => {
            busy.value = on
          },
          busy: () => busy.value,
        },
        refresh: () => Promise.resolve(),
        selection:
          selection ??
          boundaryCast<MediaSelection>(
            {
              mode: 'library',
              isSelected: () => true,
              selectedItems: ref(dragged),
              filesElsewhere: ref([]),
              clear: cleared,
              forget: () => {},
            },
            'host',
          ),
        files: () => dragged.flatMap((item) => (item.type === 'file' ? [item.file] : [])),
        folders: () => [],
        currentFolder: () => '',
        canMoveTargets: () => true,
        onDrop: () => {},
      }),
    )
    const transfer = { setData: () => {}, effectAllowed: '', types: ['application/x-kestrel-media'] }
    const target = document.createElement('div')
    target.dataset.dropFolder = dest
    const [first] = dragged
    if (first === undefined) throw new Error('nothing to drag')
    drag.onItemDragStart(first, boundaryCast<DragEvent>({ dataTransfer: transfer, preventDefault: () => {} }, 'host'))
    await drag.onDrop(boundaryCast<DragEvent>({ dataTransfer: transfer, target, preventDefault: () => {} }, 'host'))
  }

  const asItems = (n: number): LibraryItem[] =>
    files(n).map((file) => ({ type: 'file', file: boundaryCast<MediaItem>(file, 'host') }))
  const folder: LibraryItem = { type: 'folder', folder: { path: 'alt', name: 'alt', count: 0 } }

  it('starts a job for more than 20 files and lets go of the selection', async () => {
    await drop(asItems(21), 'reisen')
    await vi.waitFor(() => expect(cleared).toHaveBeenCalledOnce())
    expect(sent.map(({ path }) => path)).toEqual(['/admin/media/bulk/move'])
    expect(busy.value).toBe(false)
    expect(toasts.error).not.toHaveBeenCalled()
  })

  it('keeps every pick of a picker, the dragged files and those of other folders', async () => {
    const elsewhere = ['harbour', 'market', 'station']
    const selection = useMediaSelection({
      mode: 'pick-multi',
      items: ref(asItems(21)),
      initial: [...files(21).map(({ id }) => id), ...elsewhere],
    })
    await drop(asItems(21), 'reisen', selection)
    await vi.waitFor(() => expect(busy.value).toBe(false))
    expect(sent.map(({ path }) => path)).toEqual(['/admin/media/bulk/move'])
    await new Promise((resolve) => {
      setTimeout(resolve)
    })
    expect(selection.selectedFileIds.value).toHaveLength(24)
  })

  it('moves folders dropped along from the browser once the job is there', async () => {
    answer = (path) => (path.endsWith('/move') ? running() : { moved: 0 })
    await drop([...asItems(21), folder], 'reisen')
    await vi.waitFor(() =>
      expect(sent.map(({ path }) => path)).toEqual(['/admin/media/bulk/move', 'renameMediaFolder/alt']),
    )
  })

  it('leaves everything where it is and says why when the server does not start the job', async () => {
    answer = () => {
      throw new ApiError(409, 'raw', 'CONFLICT', false, undefined, 'bulk.start', { reason: 'too-many-jobs' })
    }
    await drop([...asItems(21), folder], 'reisen')
    await vi.waitFor(() => expect(toasts.warning).toHaveBeenCalledOnce())
    expect(fixOf(toasts.warning.mock.calls[0]?.[0] ?? '')).toBe(en['reason.bulk.too-many-jobs.fix'])
    expect(sent).toHaveLength(1)
    expect(cleared).not.toHaveBeenCalled()
  })

  it('sends one request per file up to 20', async () => {
    answer = () => ({})
    await drop(asItems(20), 'reisen')
    await vi.waitFor(() => expect(sent).toHaveLength(20))
    expect(new Set(sent.map(({ path }) => path.split('/')[0]))).toEqual(new Set(['updateMedia']))
  })

  it('goes on with the other files after one is refused', async () => {
    answer = (path) => {
      if (path === 'updateMedia/f1')
        throw new ApiError(409, 'raw', 'CONFLICT', false, undefined, 'media.update', { reason: 'name-taken' })
      return {}
    }
    await drop(asItems(4), 'reisen')
    await vi.waitFor(
      () =>
        expect(sent.map(({ path }) => path)).toEqual([
          'updateMedia/f0',
          'updateMedia/f1',
          'updateMedia/f2',
          'updateMedia/f3',
        ]),
      { timeout: 2000 },
    )
    expect(toasts.warning).not.toHaveBeenCalled()
    expect(toasts.error).not.toHaveBeenCalled()
  })
})
