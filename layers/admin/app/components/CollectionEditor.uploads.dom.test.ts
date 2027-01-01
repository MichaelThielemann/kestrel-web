import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { readBody, setResponseStatus } from 'h3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h, nextTick, Suspense } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import { en } from '#kestrel-admin/i18n/en'
import { interpolate } from '#kestrel-admin/composables/useT'
import { useToast } from '#kestrel-admin/composables/useToast'
import type { AdminSchema, Document, MediaItem } from '#kestrel-admin/types/api'
import type { SerializedBlock, SerializedField } from '#kestrel-admin/types/kestrel'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import { UploadTransportError } from '../utils/upload-transport-error'
import { useRouter } from '#imports'
import type { ApiRoute } from '../utils/capabilities'
import { flushPromises } from '@vue/test-utils'
import { answerQuestion, currentQuestion } from '../composables/useConfirmQuestion'
import { useRecordHistory } from '../composables/useRecordHistory'
import { replyToQuestion } from '../utils/__fixtures__/answer-question'
import { leaveAndStay } from '../utils/__fixtures__/leave-page'
import { mountOnPage } from '../utils/__fixtures__/mount-on-page'
import { fixOf, messageOf } from '../utils/display-text'
import type { EditorExpose } from '../utils/editor-expose'
import CollectionEditor from './CollectionEditor.vue'
import EditorConflictDialog from './EditorConflictDialog.vue'
import EditorStoredChange from './EditorStoredChange.vue'
import TranslationCopyBanner from './TranslationCopyBanner.vue'
import EditorWorkingCopyNotice from './EditorWorkingCopyNotice.vue'
import WorkingCopyDialogs from './WorkingCopyDialogs.vue'

const { schema, hero, uploads } = vi.hoisted(() => {
  const text = (label: string): SerializedField => ({
    type: 'text',
    required: false,
    unique: false,
    localized: false,
    label,
  })
  const media = (label: string, multiple = false): SerializedField => ({
    type: 'media',
    required: false,
    unique: false,
    localized: false,
    label,
    options: { multiple, accept: 'any' },
  })
  const hero: SerializedBlock = {
    name: 'hero',
    label: 'Hero',
    fields: {
      image: media('Image'),
      shots: media('Shots', true),
      items: {
        type: 'repeater',
        required: false,
        unique: false,
        localized: false,
        label: 'Items',
        options: { fields: { note: text('Note'), pic: media('Pic') } },
      },
    },
  }
  const shared = {
    mode: 'single',
    translatable: false,
    routed: false,
    published: false,
    hasSlug: false,
    seo: false,
    status: false,
    layoutField: false,
    nav: true,
    placement: 'rail',
  } as const
  const flat: AdminSchema['collections'][number] = {
    ...shared,
    name: 'upFlat',
    blocks: { enabled: false },
    editor: 'fields',
    fields: {
      title: text('Title'),
      show: { type: 'boolean', required: false, unique: false, localized: false, label: 'Show' },
      cover: { ...media('Cover'), condition: { field: 'show', op: { ne: false } } },
      gallery: media('Gallery', true),
    },
    fieldLayout: [
      { kind: 'row', fields: ['title'], tracks: [1] },
      { kind: 'row', fields: ['show'], tracks: [1] },
      { kind: 'row', fields: ['cover'], tracks: [1] },
      { kind: 'row', fields: ['gallery'], tracks: [1] },
    ],
    editorOwned: [],
    capabilities: { get: { method: 'GET', path: '/upFlat' }, set: { method: 'PUT', path: '/upFlat' } },
  }
  const paged: AdminSchema['collections'][number] = {
    ...shared,
    name: 'upBlocks',
    blocks: { enabled: true },
    editor: 'blocks',
    fields: { body: { type: 'json', required: false, unique: false, localized: false, label: 'Body' } },
    fieldLayout: [],
    editorOwned: ['body'],
    capabilities: {
      get: { method: 'GET', path: '/upBlocks' },
      getAny: { method: 'GET', path: '/admin/upBlocks' },
      set: { method: 'PUT', path: '/upBlocks' },
    },
  }
  const status: SerializedField = {
    type: 'select',
    required: false,
    unique: false,
    localized: false,
    label: 'Status',
    options: { values: ['draft', 'published'] },
  }
  const published: AdminSchema['collections'][number] = {
    ...shared,
    name: 'upPage',
    status: true,
    blocks: { enabled: false },
    editor: 'fields',
    fields: { cover: media('Cover'), status },
    fieldLayout: [{ kind: 'row', fields: ['cover'], tracks: [1] }],
    workflow: { field: 'status', live: 'published', draft: 'draft' },
    editorOwned: [],
    capabilities: { get: { method: 'GET', path: '/upPage' }, set: { method: 'PUT', path: '/upPage' } },
  }
  const many: AdminSchema['collections'][number] = {
    ...flat,
    name: 'upNew',
    mode: 'multi',
    capabilities: {
      readAny: { method: 'GET', path: '/admin/upNew/:id' },
      create: { method: 'POST', path: '/upNew' },
      update: { method: 'PATCH', path: '/upNew/:id' },
    },
  }
  const stepped: AdminSchema['collections'][number] = {
    ...published,
    name: 'upStep',
    transitions: [
      {
        name: 'publish',
        from: ['draft'],
        to: 'published',
        comment: 'none',
        run: { method: 'POST', path: '/upStep/publish' },
      },
    ],
    capabilities: { get: { method: 'GET', path: '/upStep' }, set: { method: 'PUT', path: '/upStep' } },
  }
  const live: AdminSchema['collections'][number] = {
    ...flat,
    name: 'upLive',
    published: true,
    capabilities: {
      get: { method: 'GET', path: '/upLive' },
      set: { method: 'PUT', path: '/upLive' },
      publishStatus: { method: 'GET', path: '/admin/upLive/:id/status' },
    },
  }
  const copied: AdminSchema['collections'][number] = {
    ...published,
    name: 'upCopy',
    mode: 'multi',
    fields: { title: text('Title'), cover: media('Cover'), status },
    fieldLayout: [
      { kind: 'row', fields: ['title'], tracks: [1] },
      { kind: 'row', fields: ['cover'], tracks: [1] },
    ],
    capabilities: {
      readAny: { method: 'GET', path: '/admin/upCopy/:id' },
      update: { method: 'PATCH', path: '/upCopy/:id' },
      workingCopy: { method: 'GET', path: '/admin/upCopy/:id/working-copy' },
      saveWorkingCopy: { method: 'PUT', path: '/admin/upCopy/:id/working-copy' },
      applyWorkingCopy: { method: 'POST', path: '/admin/upCopy/:id/working-copy/apply' },
      discardWorkingCopy: { method: 'DELETE', path: '/admin/upCopy/:id/working-copy' },
    },
  }
  const localized: AdminSchema['collections'][number] = {
    ...copied,
    name: 'upLang',
    translatable: true,
    status: false,
    workflow: undefined,
    fields: { title: { ...text('Title'), localized: true }, cover: { ...media('Cover'), localized: true } },
    capabilities: {
      readAny: { method: 'GET', path: '/admin/upLang/:id' },
      update: { method: 'PATCH', path: '/upLang/:id' },
      translationState: { method: 'GET', path: '/admin/state/upLang/:id' },
    },
  }
  const schema: AdminSchema = {
    locales: { all: ['de', 'en'], primary: 'de', prefixPrimary: false },
    collections: [flat, paged, published, many, stepped, live, copied, localized],
    features: [],
    capabilities: { listMedia: { method: 'GET', path: '/media' }, uploadMedia: { method: 'POST', path: '/media' } },
  }
  interface Pending {
    name: string
    resolve: (item: unknown) => void
    reject: (error: unknown) => void
    signal?: AbortSignal
  }
  const uploads: { pending: Pending[] } = { pending: [] }
  return { schema, hero, uploads }
})

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))
vi.mock('#kestrel/blocks', () => ({ blockDefinitions: [hero] }))
mockNuxtImport(
  'useUploadTransport',
  () => () => (_route: ApiRoute, body: FormData, options?: { signal?: AbortSignal }) => {
    const file = body.get('file')
    return new Promise((resolve, reject) => {
      uploads.pending.push({ name: file instanceof File ? file.name : '', resolve, reject, signal: options?.signal })
      options?.signal?.addEventListener('abort', () => reject(new ApiError(0, 'Upload aborted', 'ABORTED', false)))
    })
  },
)

const stored = (id: string, filename: string): MediaItem => ({
  id,
  filename,
  folder: '',
  contentType: 'image/png',
  size: 10,
  path: `/media/${id}/${filename}`,
  available: true,
  createdAt: 1,
  updatedAt: 1,
  provenance: { origin: 'human' },
  textOrigin: { alt: null, description: null, title: null },
  width: 10,
  height: 10,
  alt: null,
  title: null,
  description: null,
  variants: [],
  variantCounts: { done: 0, pending: 1, error: 0, failed: 0 },
  focus: null,
  framing: { focus: null, crops: {}, width: 10, height: 10, ratios: [] },
})

const unregister: (() => void)[] = []
beforeEach(() => {
  window.matchMedia = (media: string) => ({
    matches: false,
    media,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })
  uploads.pending = []
  useToast().clear()
  unregister.push(registerEndpoint('/api/limits', { method: 'GET', handler: () => ({ maxUploadBytes: null }) }))
  unregister.push(
    registerEndpoint('/api/media', { method: 'GET', handler: () => ({ items: [], total: 0, limit: 50, offset: 0 }) }),
  )
})
afterEach(() => {
  unregister.splice(0).forEach((u) => u())
})

const body = () => [
  {
    id: 'b1',
    type: 'hero',
    props: {
      image: null,
      items: [
        { note: 'one', pic: null },
        { note: 'two', pic: null },
      ],
    },
  },
  { id: 'b2', type: 'hero', props: { image: null, items: [] } },
]

async function mount(collection: 'upFlat' | 'upBlocks' | 'upPage' | 'upStep' | 'upLive') {
  const doc =
    collection === 'upFlat' || collection === 'upLive'
      ? { title: '', show: true, cover: null, gallery: [] }
      : collection === 'upBlocks'
        ? { body: body() }
        : { cover: null, status: 'draft' }
  const saved: Record<string, unknown>[] = []
  unregister.push(
    registerEndpoint(collection === 'upBlocks' ? '/api/admin/upBlocks' : `/api/${collection}`, {
      method: 'GET',
      handler: (): Document => ({ id: 'single', ...doc, createdAt: 0, updatedAt: 1 }),
    }),
    registerEndpoint(`/api/${collection}`, {
      method: 'PUT',
      handler: async (event) => {
        saved.push(boundaryCast<Record<string, unknown>>(await readBody(event), 'json'))
        return { id: 'single', ...doc, createdAt: 0, updatedAt: 2, ...saved.at(-1) }
      },
    }),
  )
  const host = defineComponent({
    render: () => h(Suspense, null, { default: () => h(CollectionEditor, { collection, id: 'single' }) }),
  })
  const wrapper = await mountOnPage(host, {}, `/${collection}`)
  await vi.waitFor(() =>
    expect(
      wrapper
        .find(
          collection === 'upBlocks'
            ? '[data-block-id="b2"] .block-tree__node-label'
            : collection === 'upPage' || collection === 'upStep'
              ? '[data-field-key="cover"]'
              : '[data-field-key="gallery"]',
        )
        .exists(),
    ).toBe(true),
  )
  return { wrapper, saved }
}

type Editor = Awaited<ReturnType<typeof mount>>['wrapper']

const editorOf = (wrapper: Editor) => boundaryCast<EditorExpose>(wrapper.findComponent(CollectionEditor).vm, 'dom')
const png = (name: string) => new File(['x'], name, { type: 'image/png' })

async function select(wrapper: Editor, block: 'b1' | 'b2') {
  await wrapper.get(`[data-block-id="${block}"] .block-tree__node-label`).trigger('click')
  await vi.waitFor(() =>
    expect(wrapper.find(`[data-history-panel="${block}"] [data-field-key="image"]`).exists()).toBe(true),
  )
}

async function start(wrapper: Editor, within: string, files: File[]) {
  const sent = uploads.pending.length
  await wrapper
    .get(`${within} [data-test="media-dropzone"]`)
    .trigger('drop', { dataTransfer: { types: ['Files'], files } })
  const confirm = await vi.waitFor(() => {
    const button = Array.from(document.body.querySelectorAll('[role="dialog"] button')).find((b) =>
      b.textContent?.trim().startsWith('Upload'),
    )
    expect(button).toBeTruthy()
    return button!
  })
  confirm.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  await vi.waitFor(() => expect(uploads.pending.length).toBeGreaterThan(sent))
  await vi.waitFor(() => expect(document.body.querySelector('[role="dialog"]')).toBeNull())
}

async function finish(index: number, id: string) {
  const upload = uploads.pending[index]!
  upload.resolve(stored(id, upload.name))
  await new Promise((r) => setTimeout(r, 0))
  await nextTick()
}

async function save(wrapper: Editor, saved: Record<string, unknown>[]) {
  await wrapper.get('form').trigger('submit')
  await vi.waitFor(() => expect(saved.length).toBeGreaterThan(0))
  return saved.at(-1)!
}

interface SavedBlock {
  id: string
  props: { image?: unknown; items?: { note: string; pic?: unknown }[] }
}
const blocksOf = (record: Record<string, unknown>) => boundaryCast<SavedBlock[]>(record.body, 'json')

async function press(wrapper: Editor, label: string) {
  await wrapper.get(`button[aria-label="${label}"]`).trigger('click')
  await nextTick()
  await nextTick()
}

const image = '[data-history-panel="b1"] [data-field-key="image"]'

describe('an upload of a media field whose block is not on screen', () => {
  it('ends up in the field of that block, as one undo step', async () => {
    const { wrapper, saved } = await mount('upBlocks')
    await select(wrapper, 'b1')
    await start(wrapper, image, [png('hero.png')])
    await select(wrapper, 'b2')

    await finish(0, 'n1')

    const after = blocksOf(await save(wrapper, saved))
    expect(after[0]!.props.image).toBe('n1')
    expect(after[1]!.props.image ?? null).toBeNull()
  })

  it('is taken back by one undo', async () => {
    const { wrapper } = await mount('upBlocks')
    await select(wrapper, 'b1')
    await start(wrapper, image, [png('hero.png')])
    await select(wrapper, 'b2')
    await finish(0, 'n1')

    editorOf(wrapper).undo()
    await nextTick()
    await select(wrapper, 'b1')

    expect(wrapper.find(`${image} [data-test="media-dropzone"]`).exists()).toBe(true)
    expect(editorOf(wrapper).canUndo).toBe(false)
  })

  it('shows its progress again when the block is shown again', async () => {
    const { wrapper } = await mount('upBlocks')
    await select(wrapper, 'b1')
    await start(wrapper, image, [png('hero.png')])
    await select(wrapper, 'b2')
    await select(wrapper, 'b1')

    expect(wrapper.get(`${image} .media-upload-row`).text()).toContain('hero.png')
    await finish(0, 'n1')
    await vi.waitFor(() => expect(wrapper.find(`${image} .field-media-row`).exists()).toBe(true))
    expect(uploads.pending).toHaveLength(1)
  })

  it('shows a failed upload with its retry again when the block is shown again', async () => {
    const { wrapper } = await mount('upBlocks')
    await select(wrapper, 'b1')
    await start(wrapper, image, [png('hero.png')])
    await select(wrapper, 'b2')

    uploads.pending[0]!.reject(new ApiError(0, 'Network error', 'NETWORK', false))
    await new Promise((r) => setTimeout(r, 0))
    await select(wrapper, 'b1')

    await press(wrapper, interpolate(en['media.upload.retryName'], { name: 'hero.png' }))
    await vi.waitFor(() => expect(uploads.pending).toHaveLength(2))
    await select(wrapper, 'b2')
    await finish(1, 'n2')
    await select(wrapper, 'b1')
    await vi.waitFor(() => expect(wrapper.find(`${image} .field-media-row`).exists()).toBe(true))
  })

  it('follows its block when the block is moved', async () => {
    const { wrapper, saved } = await mount('upBlocks')
    await select(wrapper, 'b1')
    await start(wrapper, image, [png('hero.png')])
    await press(wrapper, en['blocks.inspectorDown'])
    await select(wrapper, 'b2')

    await finish(0, 'n1')

    const after = blocksOf(await save(wrapper, saved))
    expect(after.map((b) => b.id)).toEqual(['b2', 'b1'])
    expect(after[1]!.props.image).toBe('n1')
    expect(after[0]!.props.image ?? null).toBeNull()
  })

  it('goes to the original block and never to its duplicate', async () => {
    const { wrapper, saved } = await mount('upBlocks')
    await select(wrapper, 'b1')
    await start(wrapper, image, [png('hero.png')])
    await press(wrapper, en['blocks.inspectorDuplicate'])

    await finish(0, 'n1')

    const after = blocksOf(await save(wrapper, saved))
    expect(after.map((b) => [b.id === 'b1', b.props.image ?? null])).toEqual([
      [true, 'n1'],
      [false, null],
      [false, null],
    ])
  })

  it('keeps an entry somebody set meanwhile and says so in the field', async () => {
    const { wrapper, saved } = await mount('upBlocks')
    await select(wrapper, 'b1')
    await start(wrapper, image, [png('hero.png')])
    await select(wrapper, 'b2')
    editorOf(wrapper).loadSnapshot({
      body: body().map((b) => (b.id === 'b1' ? { ...b, props: { ...b.props, image: 'chosen' } } : b)),
    })
    await nextTick()

    await finish(0, 'n1')

    const after = blocksOf(await save(wrapper, saved))
    expect(after[0]!.props.image).toBe('chosen')
    await select(wrapper, 'b1')
    expect(wrapper.get(`${image} [data-test="media-upload-kept"]`).text()).toBe(en['field.media.uploadKept'])
  })

  it('lands where it was started after the block tree was stepped back', async () => {
    const { wrapper, saved } = await mount('upBlocks')
    await select(wrapper, 'b1')
    await press(wrapper, en['blocks.inspectorDown'])
    await start(wrapper, image, [png('hero.png')])
    editorOf(wrapper).undo()
    await nextTick()
    await select(wrapper, 'b2')

    await finish(0, 'n1')

    const after = blocksOf(await save(wrapper, saved))
    expect(after.map((b) => [b.id, b.props.image ?? null])).toEqual([
      ['b1', 'n1'],
      ['b2', null],
    ])
  })

  it('goes on when its repeater row is closed', async () => {
    const { wrapper, saved } = await mount('upBlocks')
    await select(wrapper, 'b1')
    await start(wrapper, '.ui-repeater__row-wrap:nth-of-type(1) [data-field-key="pic"]', [png('row.png')])
    const toggle = wrapper.get('.ui-repeater__row-wrap:nth-of-type(1) button[aria-expanded="true"]')
    await toggle.trigger('click')

    await finish(0, 'n1')

    const after = blocksOf(await save(wrapper, saved))
    expect(after[0]!.props.items!.map((item) => item.pic ?? null)).toEqual(['n1', null])
  })

  it('says that the file is in the library when its repeater row was deleted', async () => {
    const { wrapper } = await mount('upBlocks')
    await select(wrapper, 'b1')
    await start(wrapper, '.ui-repeater__row-wrap:nth-of-type(1) [data-field-key="pic"]', [png('row.png')])
    await press(wrapper, 'Row 1, one, delete')

    await finish(0, 'n1')

    await vi.waitFor(() => expect(useToast().items).toHaveLength(1))
    expect(messageOf(useToast().items[0]!.message)).toBe(
      words('field.media.uploadRowGone_one', { name: 'row.png', field: 'Items' }),
    )
  })

  it('lands in the repeater row it was started in while another block is shown', async () => {
    const { wrapper, saved } = await mount('upBlocks')
    await select(wrapper, 'b1')
    const first = '.ui-repeater__row-wrap:nth-of-type(1) [data-field-key="pic"]'
    await start(wrapper, first, [png('row.png')])
    await select(wrapper, 'b2')

    await finish(0, 'n1')

    const after = blocksOf(await save(wrapper, saved))
    expect(after[0]!.props.items!.map((item) => item.pic ?? null)).toEqual(['n1', null])
  })

  it('says that the file is in the library when the block was deleted', async () => {
    const { wrapper, saved } = await mount('upBlocks')
    await select(wrapper, 'b1')
    await start(wrapper, image, [png('hero.png')])
    await wrapper.get('.block-fields-toolbar__remove').trigger('click')
    await nextTick()

    await finish(0, 'n1')

    await vi.waitFor(() => expect(useToast().items).toHaveLength(1))
    expect(messageOf(useToast().items[0]!.message)).toBe(
      words('field.media.uploadBlockGone_one', { name: 'hero.png', block: 'Hero' }),
    )
    const after = blocksOf(await save(wrapper, saved))
    expect(after.map((b) => b.id)).toEqual(['b2'])
  })

  it('saves without the file while it is sending and keeps the field as a change once it is stored', async () => {
    const { wrapper, saved } = await mount('upBlocks')
    await select(wrapper, 'b1')
    await start(wrapper, image, [png('hero.png')])
    await press(wrapper, en['blocks.inspectorDown'])
    await select(wrapper, 'b2')

    expect(blocksOf(await save(wrapper, saved))[1]!.props.image ?? null).toBeNull()
    await finish(0, 'n1')
    await vi.waitFor(() => expect(boundaryCast<{ dirty: boolean }>(editorOf(wrapper), 'dom').dirty).toBe(true))

    await wrapper.get('form').trigger('submit')
    await vi.waitFor(() => expect(saved).toHaveLength(2))
    expect(blocksOf(saved[1]!)[1]!.props.image).toBe('n1')
  })

  it('keeps two uploads of two blocks apart', async () => {
    const { wrapper, saved } = await mount('upBlocks')
    await select(wrapper, 'b1')
    await start(wrapper, image, [png('one.png')])
    await select(wrapper, 'b2')
    await start(wrapper, '[data-history-panel="b2"] [data-field-key="image"]', [png('two.png')])

    await finish(1, 'n2')
    await finish(0, 'n1')

    const after = blocksOf(await save(wrapper, saved))
    expect(after.map((b) => b.props.image)).toEqual(['n1', 'n2'])
  })

  it('asks before the page is left or its language is switched, and goes on when the person stays', async () => {
    const { wrapper } = await mount('upBlocks')
    const router = useRouter()
    await select(wrapper, 'b1')
    await start(wrapper, image, [png('hero.png')])
    await select(wrapper, 'b2')

    expect((await leaveAndStay(router)).title).toBe(en['ask.upload.title'])
    const moved = router.push({ query: { locale: 'en' } })
    expect((await replyToQuestion(false)).title).toBe(en['ask.upload.title'])
    await moved
    await finish(0, 'n1')
    await select(wrapper, 'b1')
    expect(wrapper.find(`${image} .field-media-row`).exists()).toBe(true)
  })
})

describe('an upload of a media field of a record without blocks', () => {
  it('goes on while its condition hides the field and lands in it', async () => {
    const { wrapper, saved } = await mount('upFlat')
    await start(wrapper, '[data-field-key="cover"]', [png('cover.png')])
    const toggle = (label: string) =>
      wrapper
        .findAll('[data-field-key="show"] button')
        .find((b) => b.text() === label)!
        .trigger('click')
    await toggle(en['field.boolean.no'])
    expect(wrapper.find('[data-field-key="cover"]').exists()).toBe(false)

    await finish(0, 'n1')
    await toggle(en['field.boolean.yes'])

    expect(wrapper.find('[data-field-key="cover"] .field-media-row').exists()).toBe(true)
    expect((await save(wrapper, saved)).cover).toBe('n1')
  })

  it('appends the files of a field with several in the order they were chosen', async () => {
    const { wrapper, saved } = await mount('upFlat')
    await start(wrapper, '[data-field-key="gallery"]', [png('a.png'), png('b.png')])
    await finish(0, 'a')
    await vi.waitFor(() => expect(uploads.pending).toHaveLength(2))
    await finish(1, 'b')

    expect((await save(wrapper, saved)).gallery).toEqual(['a', 'b'])
  })

  it('stops the upload once the person leaves the page', async () => {
    const { wrapper } = await mount('upFlat')
    await start(wrapper, '[data-field-key="cover"]', [png('cover.png')])

    const moved = useRouter().push('/elsewhere')
    await replyToQuestion(true)
    await moved

    await vi.waitFor(() => expect(uploads.pending[0]!.signal?.aborted).toBe(true))
  })
})

const shown = () =>
  useToast().items.map((toast) => [messageOf(toast.message), fixOf(toast.message), toast.action?.label])

async function fail(index: number) {
  uploads.pending[index]!.reject(new ApiError(0, 'Network error', 'NETWORK', false))
  await new Promise((r) => setTimeout(r, 0))
  await nextTick()
}

const words = (key: keyof typeof en, params: Record<string, string> = {}) => interpolate(en[key], params)
const toggleShow = (wrapper: Editor, label: string) =>
  wrapper
    .findAll('[data-field-key="show"] button')
    .find((b) => b.text() === label)!
    .trigger('click')

describe('an upload that fails while its field is not on screen', () => {
  it('says so at once with the cause and fix of the row, and leads to the field', async () => {
    const { wrapper } = await mount('upBlocks')
    await select(wrapper, 'b1')
    await start(wrapper, image, [png('hero.png')])
    await select(wrapper, 'b2')

    await fail(0)

    await vi.waitFor(() => expect(useToast().items).toHaveLength(1))
    const toast = useToast().items[0]!
    const [message, fix, action] = shown()[0]!
    expect(message!.startsWith(words('field.media.uploadFailedIn', { name: 'hero.png', field: 'Image' }))).toBe(true)
    expect(action).toBe(en['field.media.uploadFailedIn.go'])

    useToast().runAction(toast.id)
    await vi.waitFor(() => expect(wrapper.find(`${image} .media-upload-row`).exists()).toBe(true))
    const row = wrapper.get(`${image} .media-upload-row`).text()
    expect(row).toContain(
      message!.slice(words('field.media.uploadFailedIn', { name: 'hero.png', field: 'Image' }).length).trim(),
    )
    if (fix) expect(row).toContain(fix)
  })

  it('says it once for several files that fail for the same cause', async () => {
    const { wrapper } = await mount('upBlocks')
    await select(wrapper, 'b1')
    await start(wrapper, '[data-history-panel="b1"] [data-field-key="shots"]', [png('a.png'), png('b.png')])
    await select(wrapper, 'b2')

    await fail(0)
    await vi.waitFor(() => expect(uploads.pending).toHaveLength(2))
    await fail(1)

    await vi.waitFor(() => expect(shown()).toHaveLength(1))
    expect(shown()[0]![0]).toContain('a.png, b.png')
  })

  it('takes the message down once the field is on screen again', async () => {
    const { wrapper } = await mount('upBlocks')
    await select(wrapper, 'b1')
    await start(wrapper, image, [png('hero.png')])
    await select(wrapper, 'b2')
    await fail(0)
    await vi.waitFor(() => expect(useToast().items).toHaveLength(1))

    await select(wrapper, 'b1')

    expect(useToast().items).toHaveLength(0)
  })

  it('offers no way to a field its condition hides', async () => {
    const { wrapper } = await mount('upFlat')
    await start(wrapper, '[data-field-key="cover"]', [png('cover.png')])
    await toggleShow(wrapper, en['field.boolean.no'])

    await fail(0)

    await vi.waitFor(() => expect(shown()).toHaveLength(1))
    expect(shown()[0]![2]).toBeUndefined()
  })

  it('says nothing beside the row while the field is shown', async () => {
    const { wrapper } = await mount('upFlat')
    await start(wrapper, '[data-field-key="cover"]', [png('cover.png')])

    await fail(0)

    await vi.waitFor(() =>
      expect(wrapper.find('[data-field-key="cover"] .media-upload-row').text()).toContain('cover.png'),
    )
    expect(useToast().items).toHaveLength(0)
  })
})

describe('a record saved while an upload runs', () => {
  const withoutCover = [words('toast.savedWithout_one', { name: 'cover.png' }), en['toast.savedWithout.fix'], undefined]

  it('says that it was saved without the file, in place of the saved message', async () => {
    const { wrapper, saved } = await mount('upFlat')
    await start(wrapper, '[data-field-key="gallery"]', [png('cover.png')])
    await toggleShow(wrapper, en['field.boolean.no'])

    await save(wrapper, saved)

    await vi.waitFor(() => expect(shown()).toEqual([withoutCover]))
  })

  it('says it for a field that is not on screen, and takes it back once the file is saved', async () => {
    const { wrapper, saved } = await mount('upFlat')
    await start(wrapper, '[data-field-key="cover"]', [png('cover.png')])
    await toggleShow(wrapper, en['field.boolean.no'])

    await save(wrapper, saved)
    await vi.waitFor(() => expect(shown()).toEqual([withoutCover]))

    await finish(0, 'n1')
    await wrapper.get('form').trigger('submit')
    await vi.waitFor(() => expect(saved).toHaveLength(2))
    await vi.waitFor(() => expect(shown()).toEqual([[en['toast.saved'], undefined, undefined]]))
  })

  it('names every file that is not in the record, the stored ones of a running batch too', async () => {
    const { wrapper, saved } = await mount('upFlat')
    await start(wrapper, '[data-field-key="gallery"]', [png('a.png'), png('b.png')])
    await finish(0, 'a')
    await vi.waitFor(() => expect(uploads.pending).toHaveLength(2))
    await toggleShow(wrapper, en['field.boolean.no'])

    await save(wrapper, saved)

    await vi.waitFor(() =>
      expect(shown()).toEqual([
        [words('toast.savedWithout_other', { name: 'a.png, b.png' }), en['toast.savedWithout.fix'], undefined],
      ]),
    )
  })

  it('says that it was published without the file', async () => {
    const { wrapper, saved } = await mount('upPage')
    await start(wrapper, '[data-field-key="cover"]', [png('cover.png')])

    await editorOf(wrapper).setStatus('published')

    await vi.waitFor(() => expect(saved).toHaveLength(1))
    await vi.waitFor(() =>
      expect(shown()).toEqual([
        [words('toast.publishedWithout_one', { name: 'cover.png' }), en['toast.publishedWithout.fix'], undefined],
      ]),
    )
  })
})

describe('a new record saved while an upload runs in a hidden field', () => {
  async function mountNew() {
    const created: Record<string, unknown>[] = []
    unregister.push(
      registerEndpoint('/api/upNew', {
        method: 'POST',
        handler: async (event) => {
          created.push(boundaryCast<Record<string, unknown>>(await readBody(event), 'json'))
          return { id: 'r1', createdAt: 0, updatedAt: 1, ...created.at(-1) }
        },
      }),
    )
    const host = defineComponent({
      render: () => h(Suspense, null, { default: () => h(CollectionEditor, { collection: 'upNew', id: 'new' }) }),
    })
    const wrapper = await mountOnPage(host, {}, '/upNew')
    await vi.waitFor(() => expect(wrapper.find('[data-field-key="show"]').exists()).toBe(true))
    await toggleShow(wrapper, en['field.boolean.yes'])
    await start(wrapper, '[data-field-key="cover"]', [png('cover.png')])
    await toggleShow(wrapper, en['field.boolean.no'])
    return { wrapper, created }
  }

  it('asks first; staying keeps the upload, and the next save creates one record with the file', async () => {
    const { wrapper, created } = await mountNew()

    await wrapper.get('form').trigger('submit')
    const question = await replyToQuestion(false)
    expect([question.title, question.text]).toEqual([en['ask.upload.title'], en['ask.upload.writeText']])
    expect(created).toHaveLength(0)
    await finish(0, 'n1')
    await wrapper.get('form').trigger('submit')

    await vi.waitFor(() => expect(created).toHaveLength(1))
    expect(created[0]!.cover).toBe('n1')
  })

  it('claims no running upload once the person chose to leave it', async () => {
    const { wrapper, created } = await mountNew()

    await wrapper.get('form').trigger('submit')
    await replyToQuestion(true)

    await vi.waitFor(() => expect(created).toHaveLength(1))
    await vi.waitFor(() => expect(shown()).toEqual([[en['toast.saved'], undefined, undefined]]))
  })
})

const addRow = (wrapper: Editor) =>
  wrapper
    .findAll('[data-history-panel="b1"] button')
    .find((b) => b.text() === en['field.repeater.add'])!
    .trigger('click')
const pics = (record: Record<string, unknown>) => blocksOf(record)[0]!.props.items!.map((item) => item.pic ?? null)
const lastRow = '.ui-repeater__row-wrap:nth-of-type(2) [data-field-key="pic"]'

describe('a repeater row that is gone when its upload ends', () => {
  it('never lends its place to a row added later', async () => {
    const { wrapper, saved } = await mount('upBlocks')
    await select(wrapper, 'b1')
    await start(wrapper, lastRow, [png('row.png')])
    await press(wrapper, 'Row 2, two, delete')
    await select(wrapper, 'b2')
    await select(wrapper, 'b1')
    await addRow(wrapper)

    await finish(0, 'n1')

    expect(pics(await save(wrapper, saved))).toEqual([null, null])
  })

  it('is not the row that stands at its place after stepping back', async () => {
    const { wrapper, saved } = await mount('upBlocks')
    await select(wrapper, 'b1')
    await press(wrapper, 'Row 2, two, delete')
    await addRow(wrapper)
    await start(wrapper, lastRow, [png('row.png')])
    await select(wrapper, 'b2')
    editorOf(wrapper).undo()
    await nextTick()
    editorOf(wrapper).undo()
    await nextTick()

    await finish(0, 'n1')

    await vi.waitFor(() => expect(useToast().items).toHaveLength(1))
    expect(messageOf(useToast().items[0]!.message)).toBe(
      words('field.media.uploadRowGone_one', { name: 'row.png', field: 'Items' }),
    )
    await select(wrapper, 'b1')
    await addRow(wrapper)
    expect(pics(await save(wrapper, saved))).toEqual([null, null, null])
  })
})

describe('a file that lands while the conflict dialog is open', () => {
  it.each([
    ['a field on screen', false],
    ['a field off screen', true],
  ])('is saved with the chosen version, for %s', async (_title, hidden) => {
    const { wrapper } = await mount('upFlat')
    const theirs = { id: 'single', title: 'theirs', show: true, cover: null, gallery: [], createdAt: 0, updatedAt: 5 }
    const sent: Record<string, unknown>[] = []
    unregister.push(
      registerEndpoint('/api/upFlat', { method: 'GET', handler: () => theirs }),
      registerEndpoint('/api/upFlat', {
        method: 'PUT',
        handler: async (event) => {
          sent.push(boundaryCast<Record<string, unknown>>(await readBody(event), 'json'))
          if (sent.length > 1) return { ...theirs, ...sent.at(-1), updatedAt: 6 }
          setResponseStatus(event, 409)
          return { error: 'stale', code: 'CONFLICT', retryable: false, details: { reason: 'stale', updatedAt: 5 } }
        },
      }),
    )
    await start(wrapper, '[data-field-key="cover"]', [png('cover.png')])
    if (hidden) await toggleShow(wrapper, en['field.boolean.no'])
    await wrapper.get('[data-field-key="title"] input').setValue('mine')
    await wrapper.get('form').trigger('submit')
    const button = (name: string) =>
      [...document.body.querySelectorAll<HTMLButtonElement>('.ui-dialog__content button')].find(
        (el) => el.textContent?.trim() === name,
      )
    await vi.waitFor(() => expect(button(en['editor.conflictTakeMine'])).toBeTruthy())

    await finish(0, 'n1')
    button(en['editor.conflictTakeMine'])!.click()
    await vi.waitFor(() => expect(button(en['editor.conflictApply'])!.disabled).toBe(false))
    button(en['editor.conflictApply'])!.click()

    await vi.waitFor(() => expect(sent).toHaveLength(2))
    expect(sent[1]!.cover).toBe('n1')
  })
})

describe('a file that a replaced field with a maximum has no room for', () => {
  it.each([
    ['one of one', ['a', 'b'], ['one.png'], '“one.png” was not inserted. The field “Gallery” is at its maximum of 2.'],
    [
      'the second of two',
      ['a'],
      ['one.png', 'two.png'],
      '“two.png” was not inserted. The field “Gallery” is at its maximum of 2.',
    ],
  ])('is named in a message with the cause, for %s', async (_title, gallery, names, said) => {
    const flat = schema.collections.find((collection) => collection.name === 'upFlat')!
    const before = flat.fields.gallery!
    flat.fields.gallery = { ...before, options: { multiple: true, accept: 'any', max: 2 } }
    try {
      const { wrapper } = await mount('upFlat')
      const theirs = { id: 'single', title: 'theirs', show: true, cover: null, gallery, createdAt: 0, updatedAt: 5 }
      let refused = false
      unregister.push(
        registerEndpoint('/api/upFlat', { method: 'GET', handler: () => theirs }),
        registerEndpoint('/api/upFlat', {
          method: 'PUT',
          handler: (event) => {
            refused = true
            setResponseStatus(event, 409)
            return { error: 'stale', code: 'CONFLICT', retryable: false, details: { reason: 'stale', updatedAt: 5 } }
          },
        }),
      )
      await start(wrapper, '[data-field-key="gallery"]', names.map(png))
      await wrapper.get('[data-field-key="title"] input').setValue('mine')
      await wrapper.get('form').trigger('submit')
      const button = (name: string) =>
        [...document.body.querySelectorAll<HTMLButtonElement>('.ui-dialog__content button')].find(
          (el) => el.textContent?.trim() === name,
        )
      await vi.waitFor(() => expect(button(en['editor.conflictTakeStored'])).toBeTruthy())
      expect(refused).toBe(true)
      for (const [index] of names.entries()) {
        await vi.waitFor(() => expect(uploads.pending).toHaveLength(index + 1))
        await finish(index, `n${index + 1}`)
      }
      button(en['editor.conflictTakeStored'])!.click()
      await vi.waitFor(() => expect(button(en['editor.conflictApply'])!.disabled).toBe(false))
      button(en['editor.conflictApply'])!.click()

      await vi.waitFor(() =>
        expect(useToast().items.map((toast) => [messageOf(toast.message), fixOf(toast.message)])).toContainEqual([
          `${said} The file is in the library.`,
          'Remove a file from the field, then choose from the library.',
        ]),
      )
      expect(useToast().items.find((toast) => messageOf(toast.message).includes('maximum'))!.type).toBe('warning')
    } finally {
      flat.fields.gallery = before
    }
  })
})

describe('the way to a failed upload', () => {
  async function failOffScreen() {
    const mounted = await mount('upBlocks')
    await select(mounted.wrapper, 'b1')
    await start(mounted.wrapper, image, [png('hero.png')])
    await select(mounted.wrapper, 'b2')
    await fail(0)
    await vi.waitFor(() => expect(useToast().items).toHaveLength(1))
    return mounted
  }

  it('follows the block to where it was moved since', async () => {
    const { wrapper } = await failOffScreen()
    await press(wrapper, en['blocks.inspectorUp'])

    useToast().runAction(useToast().items[0]!.id)

    await vi.waitFor(() => expect(wrapper.find(`${image} .media-upload-row`).exists()).toBe(true))
  })

  it('puts the focus on the retry button of the file', async () => {
    await failOffScreen()

    useToast().runAction(useToast().items[0]!.id)

    await vi.waitFor(() => expect(document.activeElement?.classList.contains('media-upload-row__retry')).toBe(true))
  })
})

describe('the message that a record was stored without a file', () => {
  async function savedWithout() {
    const mounted = await mount('upFlat')
    await start(mounted.wrapper, '[data-field-key="cover"]', [png('cover.png')])
    await toggleShow(mounted.wrapper, en['field.boolean.no'])
    await save(mounted.wrapper, mounted.saved)
    await vi.waitFor(() => expect(shown()).toHaveLength(1))
    return mounted
  }
  const messages = () => useToast().items.map((toast) => messageOf(toast.message))

  it('gives way to where the file is, once it has arrived', async () => {
    await savedWithout()

    await finish(0, 'n1')

    await vi.waitFor(() =>
      expect(messages()).toEqual([words('toast.nowInField_one', { name: 'cover.png', field: 'Cover' })]),
    )
  })

  it('gives way to the failure, when the upload fails', async () => {
    await savedWithout()

    await fail(0)

    await vi.waitFor(() => expect(messages()).toHaveLength(1))
    expect(messages()[0]!.startsWith(words('field.media.uploadFailedIn', { name: 'cover.png', field: 'Cover' }))).toBe(
      true,
    )
  })

  it('goes when the upload is cancelled', async () => {
    const { wrapper } = await savedWithout()
    await toggleShow(wrapper, en['field.boolean.yes'])

    await press(wrapper, interpolate(en['media.upload.cancelName'], { name: 'cover.png' }))

    await vi.waitFor(() => expect(messages()).toEqual([]))
  })

  it('goes with the editor', async () => {
    const { wrapper } = await savedWithout()

    wrapper.unmount()

    expect(messages()).toEqual([])
  })

  it('asks only to save where a save of the live record is public at once', async () => {
    const { wrapper } = await mount('upPage')
    await start(wrapper, '[data-field-key="cover"]', [png('cover.png')])

    await editorOf(wrapper).setStatus('published')

    await vi.waitFor(() => expect(shown()[0]?.[1]).toBe(en['toast.publishedWithout.fix']))
  })

  it('asks to publish too where the record has workflow steps', async () => {
    const { wrapper } = await mount('upStep')
    await start(wrapper, '[data-field-key="cover"]', [png('cover.png')])

    await editorOf(wrapper).setStatus('published')

    await vi.waitFor(() => expect(shown()[0]?.[1]).toBe(en['toast.publishedWithout.fixPublish']))
  })

  it('names only the files that the written record lacks', async () => {
    let release: (() => void) | undefined
    let hold = false
    unregister.push(
      registerEndpoint('/api/admin/upLive/single/status', {
        method: 'GET',
        handler: async () => {
          if (hold)
            await new Promise<void>((resolve) => {
              release = resolve
            })
          return []
        },
      }),
    )
    const { wrapper, saved } = await mount('upLive')
    await start(wrapper, '[data-field-key="cover"]', [png('cover.png')])
    await toggleShow(wrapper, en['field.boolean.no'])
    hold = true
    await wrapper.get('form').trigger('submit')
    await vi.waitFor(() => expect(release).toBeTruthy())
    hold = false

    await finish(0, 'n1')
    release!()

    await vi.waitFor(() => expect(saved).toHaveLength(1))
    expect(saved[0]!.cover).toBe('n1')
    await new Promise((r) => setTimeout(r, 50))
    expect(messages().filter((message) => message.includes('cover.png'))).toEqual([])
  })
})

describe('the block tree while a media field uploads', () => {
  it('marks the block until the file has arrived', async () => {
    const { wrapper } = await mount('upBlocks')
    const row = () => wrapper.get('[data-block-id="b1"] .block-tree__node-label').html()
    await select(wrapper, 'b1')
    await start(wrapper, image, [png('hero.png')])
    await select(wrapper, 'b2')

    expect(row()).toContain(en['blocks.uploading'])
    expect(row()).toContain('ui-mark--busy')
    await finish(0, 'n1')

    await vi.waitFor(() => expect(row()).not.toContain(en['blocks.uploading']))
  })
})

const messages = () => useToast().items.map((toast) => messageOf(toast.message))
const failedLead = (name: string, field: string) => words('field.media.uploadFailedIn', { name, field })

describe('an upload that got no answer while its field is not on screen', () => {
  it('names the field and the file without calling it failed', async () => {
    const { wrapper } = await mount('upBlocks')
    await select(wrapper, 'b1')
    await start(wrapper, image, [png('hero.png')])
    await select(wrapper, 'b2')

    uploads.pending[0]!.reject(new UploadTransportError(0, 'Upload failed', 'NETWORK'))

    await vi.waitFor(() => expect(useToast().items).toHaveLength(1))
    const message = messageOf(useToast().items[0]!.message)
    expect(message.startsWith(words('field.media.uploadIn', { name: 'hero.png', field: 'Image' }))).toBe(true)
    expect(message).not.toContain('failed')
  })
})

const emitter = (vm: unknown) => boundaryCast<{ $emit: (name: string, value?: string) => void }>(vm, 'dom')

describe('what an upload that ends says', () => {
  async function savedWhileRunning() {
    const mounted = await mount('upFlat')
    await start(mounted.wrapper, '[data-field-key="cover"]', [png('cover.png')])
    await toggleShow(mounted.wrapper, en['field.boolean.no'])
    await save(mounted.wrapper, mounted.saved)
    await vi.waitFor(() => expect(shown()).toHaveLength(1))
    return mounted
  }
  const refuse = async () => {
    uploads.pending[0]!.reject(new ApiError(415, 'Unsupported type', 'UNSUPPORTED', false))
    await new Promise((r) => setTimeout(r, 0))
    await nextTick()
  }

  it('says that the server refused a file whose field is off screen', async () => {
    const { wrapper } = await mount('upFlat')
    await start(wrapper, '[data-field-key="cover"]', [png('cover.png')])
    await toggleShow(wrapper, en['field.boolean.no'])

    await refuse()

    await vi.waitFor(() => expect(shown()).toHaveLength(1))
    expect(shown()[0]!.slice(0, 2)).toEqual([
      `${words('field.media.uploadRefused_one', { name: 'cover.png' })} ${words('media.upload.endingRefused', { ending: '.png' })}`,
      en['field.media.uploadRefused.type'],
    ])
    expect(useToast().items[0]!.type).toBe('warning')
  })

  it('no longer calls a refused file running', async () => {
    await savedWhileRunning()

    await refuse()

    await vi.waitFor(() => expect(messages()).toHaveLength(1))
    expect(messages()[0]!.startsWith(words('field.media.uploadRefused_one', { name: 'cover.png' }))).toBe(true)
  })

  it('does not call a file running that arrived while the record was written', async () => {
    const { wrapper } = await mount('upFlat')
    let release: (() => void) | undefined
    unregister.push(
      registerEndpoint('/api/upFlat', {
        method: 'PUT',
        handler: async () => {
          await new Promise<void>((resolve) => {
            release = resolve
          })
          return { id: 'single', title: 'x', show: false, cover: null, gallery: [], createdAt: 0, updatedAt: 2 }
        },
      }),
    )
    await start(wrapper, '[data-field-key="cover"]', [png('cover.png')])
    await toggleShow(wrapper, en['field.boolean.no'])
    await wrapper.get('form').trigger('submit')
    await vi.waitFor(() => expect(release).toBeTruthy())

    await finish(0, 'n1')
    release!()

    await vi.waitFor(() =>
      expect(messages()).toEqual([words('toast.nowInField_one', { name: 'cover.png', field: 'Cover' })]),
    )
  })

  it('keeps two files of one name apart', async () => {
    const { wrapper, saved } = await mount('upFlat')
    await start(wrapper, '[data-field-key="cover"]', [png('image.png')])
    await start(wrapper, '[data-field-key="gallery"]', [png('image.png')])
    await toggleShow(wrapper, en['field.boolean.no'])
    await save(wrapper, saved)
    await vi.waitFor(() => expect(shown()).toHaveLength(1))

    await finish(0, 'n1')

    await vi.waitFor(() => expect(messages()).toEqual([words('toast.savedWithout_one', { name: 'image.png' })]))
    await finish(1, 'n2')
    await vi.waitFor(() =>
      expect(messages()).toEqual([
        [
          words('toast.nowInField_one', { name: 'image.png', field: 'Cover' }),
          words('toast.nowInField_one', { name: 'image.png', field: 'Gallery' }),
        ].join(' '),
      ]),
    )
  })

  it('takes the failure back when a retry succeeds', async () => {
    const { wrapper, saved } = await mount('upFlat')
    await start(wrapper, '[data-field-key="cover"]', [png('cover.png')])
    await wrapper.get('[data-field-key="title"] input').setValue('mine')
    await save(wrapper, saved)
    await vi.waitFor(() => expect(shown()).toHaveLength(1))
    await fail(0)
    await vi.waitFor(() => expect(messages()[0]?.startsWith(failedLead('cover.png', 'Cover'))).toBe(true))

    await press(wrapper, interpolate(en['media.upload.retryName'], { name: 'cover.png' }))
    await vi.waitFor(() => expect(uploads.pending).toHaveLength(2))
    await finish(1, 'n1')

    await vi.waitFor(() =>
      expect(messages()).toEqual([words('toast.nowInField_one', { name: 'cover.png', field: 'Cover' })]),
    )
  })
})

describe('a field the other side of a conflict filled meanwhile', () => {
  it('keeps their file and says that the upload was not inserted', async () => {
    const { wrapper } = await mount('upFlat')
    const theirs = {
      id: 'single',
      title: 'theirs',
      show: true,
      cover: 'other',
      gallery: [],
      createdAt: 0,
      updatedAt: 5,
    }
    const sent: Record<string, unknown>[] = []
    unregister.push(
      registerEndpoint('/api/upFlat', { method: 'GET', handler: () => theirs }),
      registerEndpoint('/api/upFlat', {
        method: 'PUT',
        handler: async (event) => {
          sent.push(boundaryCast<Record<string, unknown>>(await readBody(event), 'json'))
          if (sent.length > 1) return { ...theirs, ...sent.at(-1), updatedAt: 6 }
          setResponseStatus(event, 409)
          return { error: 'stale', code: 'CONFLICT', retryable: false, details: { reason: 'stale', updatedAt: 5 } }
        },
      }),
    )
    await start(wrapper, '[data-field-key="cover"]', [png('cover.png')])
    await wrapper.get('[data-field-key="title"] input').setValue('mine')
    await wrapper.get('form').trigger('submit')
    const button = (name: string) =>
      [...document.body.querySelectorAll<HTMLButtonElement>('.ui-dialog__content button')].find(
        (el) => el.textContent?.trim() === name,
      )
    await vi.waitFor(() => expect(button(en['editor.conflictTakeMine'])).toBeTruthy())

    await finish(0, 'n1')
    button(en['editor.conflictTakeMine'])!.click()
    await vi.waitFor(() => expect(button(en['editor.conflictApply'])!.disabled).toBe(false))
    button(en['editor.conflictApply'])!.click()

    await vi.waitFor(() => expect(sent).toHaveLength(2))
    expect(sent[1]!.cover ?? 'other').toBe('other')
    await vi.waitFor(() =>
      expect(shown().map(([message, fix]) => [message, fix])).toContainEqual([
        words('field.media.uploadReplaced_one', { name: 'cover.png', field: 'Cover' }),
        en['field.media.uploadReplaced.fix'],
      ]),
    )
  })
})

describe('a file that lands while the working copy dialog is open', () => {
  it('is in the form after the copy was loaded', async () => {
    let reads = 0
    const state = { title: 'a', cover: null, status: 'draft' }
    unregister.push(
      registerEndpoint('/api/admin/upCopy/p1', {
        method: 'GET',
        handler: () => {
          reads += 1
          return {
            id: 'p1',
            ...state,
            ...(reads > 1 ? { title: 'theirs', updatedAt: 5 } : { updatedAt: 1 }),
            createdAt: 0,
          }
        },
      }),
      registerEndpoint('/api/admin/upCopy/p1/working-copy', {
        method: 'GET',
        handler: () => ({
          collection: 'upCopy',
          documentId: 'p1',
          locale: 'de',
          snapshot: { ...state, title: 'mine' },
          base: state,
          bytes: 1,
          updatedAt: 30,
          baseUpdatedAt: 1,
          baseRevisionId: null,
          mine: false,
        }),
      }),
    )
    const host = defineComponent({
      render: () => h(Suspense, null, { default: () => h(CollectionEditor, { collection: 'upCopy', id: 'p1' }) }),
    })
    const wrapper = await mountOnPage(host, {}, '/upCopy')
    await vi.waitFor(() => expect(wrapper.find('[data-field-key="cover"]').exists()).toBe(true))
    await start(wrapper, '[data-field-key="cover"]', [png('cover.png')])
    emitter(wrapper.findComponent(EditorWorkingCopyNotice).vm).$emit('load')
    const dialogs = wrapper.findComponent(WorkingCopyDialogs)
    await vi.waitFor(() => expect(dialogs.props('loadConflict')).toBeTruthy())

    await finish(0, 'n1')
    emitter(dialogs.vm).$emit('takeCopy')

    await vi.waitFor(() => expect(editorOf(wrapper).values.title).toBe('mine'))
    await vi.waitFor(() => expect(editorOf(wrapper).values.cover).toBe('n1'))
  })
})

function openDialog(): () => void {
  const dialog = document.createElement('div')
  dialog.setAttribute('role', 'dialog')
  document.body.append(dialog)
  return () => dialog.remove()
}

interface Flow {
  wrapper: Editor
  confirm: () => unknown
  held: { reached: () => boolean; release: (fail?: boolean) => void }
}

function gate() {
  let open: ((fail: boolean) => void) | null = null
  return {
    wait: () =>
      new Promise<boolean>((resolve) => {
        open = resolve
      }),
    reached: () => open !== null,
    release: (fail = false) => open!(fail),
  }
}

const theirs = { id: 'single', title: 'theirs', show: true, cover: null, gallery: [], createdAt: 0, updatedAt: 5 }

async function discardAndReload(): Promise<Flow> {
  const { wrapper } = await mount('upFlat')
  await uploadCover(wrapper)
  const held = gate()
  let hold = false
  unregister.push(
    registerEndpoint('/api/upFlat', {
      method: 'GET',
      handler: async (event) => {
        if (hold && (await held.wait())) {
          setResponseStatus(event, 500)
          return { error: 'boom', code: 'INTERNAL', retryable: false }
        }
        return theirs
      },
    }),
  )
  await wrapper.get('[data-field-key="title"] input').setValue('mine')
  document.dispatchEvent(new Event('visibilitychange'))
  await vi.waitFor(() => expect(wrapper.findComponent(EditorStoredChange).exists()).toBe(true))
  emitter(wrapper.findComponent(EditorStoredChange).vm).$emit('reload')
  await vi.waitFor(() => expect(currentQuestion()).not.toBeNull())
  return {
    wrapper,
    held,
    confirm: () => {
      hold = true
      answerQuestion(true)
    },
  }
}

async function copyALanguage(): Promise<Flow> {
  const row = { id: 'p1', title: '', cover: null, createdAt: 0, updatedAt: 1, _translations: { de: true, en: false } }
  const held = gate()
  let hold = false
  unregister.push(
    registerEndpoint('/api/admin/state/upLang/p1', {
      method: 'GET',
      handler: () => ({
        id: 'p1',
        source: 'de',
        sourceChangedAt: null,
        locales: { en: { translated: false, stored: false, changedAt: null, basedOn: null, stale: false } },
      }),
    }),
  )
  unregister.push(
    registerEndpoint('/api/admin/upLang/p1', {
      method: 'GET',
      handler: async (event) => {
        if (!event.path.includes('locale=de')) return row
        if (hold && (await held.wait())) {
          setResponseStatus(event, 500)
          return { error: 'boom', code: 'INTERNAL', retryable: false }
        }
        return { ...row, title: 'Titel', cover: 'src' }
      },
    }),
  )
  const host = defineComponent({
    render: () =>
      h(Suspense, null, { default: () => h(CollectionEditor, { collection: 'upLang', id: 'p1', localeParam: 'en' }) }),
  })
  const wrapper = await mountOnPage(host, {}, '/upLang')
  await vi.waitFor(() => expect(wrapper.find('[data-field-key="cover"]').exists()).toBe(true))
  await uploadCover(wrapper)
  await wrapper.get('[data-field-key="title"] input').setValue('mine')
  emitter(wrapper.findComponent(TranslationCopyBanner).vm).$emit('copy', 'de')
  await vi.waitFor(() => expect(currentQuestion()).not.toBeNull())
  return {
    wrapper,
    held,
    confirm: () => {
      hold = true
      answerQuestion(true)
    },
  }
}

async function savedVersionOfAConflict(): Promise<Flow> {
  const { wrapper } = await mount('upFlat')
  const held = gate()
  unregister.push(
    registerEndpoint('/api/upFlat', {
      method: 'GET',
      handler: async () => {
        await held.wait()
        return theirs
      },
    }),
    registerEndpoint('/api/upFlat', {
      method: 'PUT',
      handler: (event) => {
        setResponseStatus(event, 409)
        return { error: 'stale', code: 'CONFLICT', retryable: false, details: { reason: 'stale', updatedAt: 5 } }
      },
    }),
  )
  await uploadCover(wrapper)
  await wrapper.get('[data-field-key="title"] input').setValue('mine')
  await wrapper.get('form').trigger('submit')
  return {
    wrapper,
    held,
    confirm: async () => {
      await vi.waitFor(() => expect(wrapper.findComponent(EditorConflictDialog).exists()).toBe(true))
      emitter(wrapper.findComponent(EditorConflictDialog).vm).$emit('takeStored')
    },
  }
}

async function restoreAVersion(): Promise<Flow> {
  const { wrapper } = await mount('upFlat')
  const held = gate()
  unregister.push(
    registerEndpoint('/api/upFlat', {
      method: 'GET',
      handler: async () => {
        await held.wait()
        return theirs
      },
    }),
  )
  await uploadCover(wrapper)
  let history: ReturnType<typeof useRecordHistory> | undefined
  const Page = defineComponent({
    setup() {
      history = useRecordHistory({
        collection: 'upFlat',
        id: 'single',
        def: computed(() => null),
        editor: () => editorOf(wrapper),
      })
      return () => h('div')
    },
  })
  const page = await mountSuspended(Page)
  unregister.push(() => page.unmount())
  history!.historyOpen.value = true
  await nextTick()
  return {
    wrapper,
    held,
    confirm: () =>
      void history!.onRestored().then(() => {
        history!.historyOpen.value = false
      }),
  }
}

const inFieldOrNamed = async (wrapper: Editor) => {
  await new Promise((r) => setTimeout(r, 100))
  await vi.waitFor(() =>
    expect(
      editorOf(wrapper).values.cover === 'n1' ||
        messages().some((message) => message.includes('cover.png') && message.includes('Cover')),
    ).toBe(true),
  )
}
const removeCover = (wrapper: Editor) =>
  wrapper
    .findAll('[data-field-key="cover"] button')
    .find((b) => /^Remove/.test(b.attributes('aria-label') ?? ''))!
    .trigger('click')
const uploadCover = (wrapper: Editor) => start(wrapper, '[data-field-key="cover"]', [png('cover.png')])

describe('a file that lands while the values are being replaced', () => {
  it.each<[string, () => Promise<Flow>]>([
    ['a discard and reload', discardAndReload],
    ['a restored version', restoreAVersion],
    ['a copied translation', copyALanguage],
    ['the saved version of a conflict', savedVersionOfAConflict],
  ])('is in the field or named after %s, whether it lands at the question or during the read', async (_way, flow) => {
    for (const lands of ['question', 'read'] as const) {
      const { wrapper, confirm, held } = await flow()
      const conflict = _way === 'the saved version of a conflict'
      const land = () => finish(uploads.pending.length - 1, 'n1')
      if (conflict) {
        await vi.waitFor(() => expect(held.reached()).toBe(true))
        if (lands === 'read') await land()
        held.release()
        await vi.waitFor(() => expect(wrapper.findComponent(EditorConflictDialog).exists()).toBe(true))
        if (lands === 'question') await land()
        await confirm()
      } else {
        if (lands === 'question') await land()
        void confirm()
        await vi.waitFor(() => expect(held.reached()).toBe(true))
        if (lands === 'read') await land()
        held.release()
      }

      await inFieldOrNamed(wrapper)
      wrapper.unmount()
      useToast().clear()
      document.body.innerHTML = ''
      uploads.pending = []
    }
  })

  it('does not bring back a file that was removed on purpose', async () => {
    const { wrapper } = await mount('upFlat')
    await uploadCover(wrapper)
    const close = openDialog()
    await finish(0, 'n1')
    close()
    await removeCover(wrapper)

    await editorOf(wrapper).reload()

    await new Promise((r) => setTimeout(r, 100))
    expect(editorOf(wrapper).values.cover).toBeNull()
  })

  it('forgets what landed behind a question that was cancelled', async () => {
    const { wrapper } = await discardAndReload()
    await finish(0, 'n1')
    answerQuestion(false)
    await flushPromises()
    await removeCover(wrapper)

    await editorOf(wrapper).reload()

    await new Promise((r) => setTimeout(r, 100))
    expect(editorOf(wrapper).values.cover).toBeNull()
  })

  it('keeps the file when the read fails', async () => {
    const { wrapper, confirm, held } = await copyALanguage()
    await finish(0, 'n1')
    void confirm()
    await vi.waitFor(() => expect(held.reached()).toBe(true))
    held.release(true)

    await new Promise((r) => setTimeout(r, 200))
    expect(editorOf(wrapper).values.cover).toBe('n1')
  })
})
