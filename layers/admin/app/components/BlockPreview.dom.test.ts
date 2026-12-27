import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { PreviewSnapshot } from '#kestrel-core/app/utils/preview-channel'
import type { BlockNode, MediaItem } from '#kestrel-admin/types/api'
import { notifyMediaFramed } from '../composables/useMediaChanges'
import { editorFormContextKey, type EditorFormContext } from '../utils/editor-form-context'
import BlockPreview from './BlockPreview.vue'
import { spyOnTimer } from '../utils/__fixtures__/timers'

const published = vi.hoisted(() => ({ snapshots: [] as unknown[] }))

vi.mock('#kestrel-core/app/utils/preview-channel', async (importOriginal) => {
  const original = await importOriginal<typeof import('#kestrel-core/app/utils/preview-channel')>()
  return {
    ...original,
    publishPreview: (_key: string, snapshot: unknown) => {
      published.snapshots.push(snapshot)
    },
  }
})

function titles(): unknown[] {
  return published.snapshots.map((snapshot) => boundaryCast<PreviewSnapshot>(snapshot, 'json').document.title)
}

function provideContext(values: Record<string, unknown>) {
  const valuesRevision = ref(0)
  onTestFinished(
    watch(
      values,
      () => {
        valuesRevision.value++
      },
      { deep: true, flush: 'sync' },
    ),
  )
  const ctx = {
    values,
    valuesRevision,
    locale: ref('en'),
    pageFieldsBindings: computed(() => ({ id: 'page-1', collection: 'pages', fields: { title: {}, slug: {} } })),
  }
  return { [editorFormContextKey]: boundaryCast<EditorFormContext>(ctx, 'host') }
}

async function mountPreview(content: BlockNode[] = []) {
  const values = reactive<Record<string, unknown>>({ title: 'Start', slug: 'start' })
  const wrapper = await mountSuspended(BlockPreview, {
    props: { content },
    global: { provide: provideContext(values) },
  })
  onTestFinished(() => wrapper.unmount())
  published.snapshots.length = 0
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
  return { wrapper, values }
}

async function type(values: Record<string, unknown>, text: string, gapMs: number): Promise<void> {
  for (const char of text) {
    values.title = `${String(values.title)}${char}`
    await nextTick()
    vi.advanceTimersByTime(gapMs)
  }
}

describe('BlockPreview', () => {
  afterEach(() => {
    vi.useRealTimers()
    published.snapshots.length = 0
  })

  it('updates the preview once after a burst of typing at a steady pace, with the last state', async () => {
    const { values } = await mountPreview()

    await type(values, 'abcd', 200)
    expect(published.snapshots).toHaveLength(0)

    vi.advanceTimersByTime(300)
    expect(titles()).toEqual(['Startabcd'])
  })

  it('sends the name the editor gives each block, nested ones too, in the language of the admin', async () => {
    const { values } = await mountPreview([
      {
        id: 'a',
        type: 'columns',
        props: {},
        slots: { left: [{ id: 'b', type: 'hero', props: { heading: 'Opening hours' } }] },
      },
    ])
    await type(values, 'x', 300)
    const names = published.snapshots
      .map((snapshot) => boundaryCast<PreviewSnapshot>(snapshot, 'json').blockNames)
      .at(-1)
    expect(names?.lang).toBe('en')
    expect(names?.byId?.b).toBe(`${names?.byType.hero} – Opening hours`)
    expect(names?.byId?.a).toBe(names?.byType.columns)
  })

  it('keeps updating the preview while typing goes on, and renders the last state when it stops', async () => {
    const { values } = await mountPreview()

    const delays = spyOnTimer('setTimeout')
    await type(values, 'x'.repeat(30), 100)
    expect(delays()).toContain(300)
    const during = published.snapshots.length
    expect(during).toBeGreaterThanOrEqual(2)
    expect(during).toBeLessThanOrEqual(3)

    vi.advanceTimersByTime(300)
    expect(titles().at(-1)).toBe(`Start${'x'.repeat(30)}`)
  })

  it('publishes a change 300 ms after it, not before', async () => {
    const { values } = await mountPreview()

    await type(values, 'a', 0)
    vi.advanceTimersByTime(299)
    expect(published.snapshots).toHaveLength(0)
    vi.advanceTimersByTime(1)
    expect(titles()).toEqual(['Starta'])
  })

  it('publishes a pending change when the preview closes, so nothing typed is lost', async () => {
    const { wrapper, values } = await mountPreview()

    await type(values, 'yz', 10)
    expect(published.snapshots).toHaveLength(0)
    wrapper.unmount()

    expect(titles()).toEqual(['Startyz'])
  })

  it('publishes at once on refresh and drops the pending update, so the state is not published twice', async () => {
    const { wrapper, values } = await mountPreview()

    await type(values, 'ab', 10)
    expect(published.snapshots).toHaveLength(0)
    await wrapper.get('button[aria-label="Reload preview"]').trigger('click')
    expect(titles()).toEqual(['Startab'])

    vi.advanceTimersByTime(2000)
    expect(titles()).toEqual(['Startab'])
  })

  it('publishes at once when the preview opens in a new tab, and drops the pending update', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    onTestFinished(() => {
      open.mockRestore()
    })
    const { wrapper, values } = await mountPreview()

    await type(values, 'cd', 10)
    expect(published.snapshots).toHaveLength(0)
    await wrapper.get('button[aria-label="Preview in a new tab"]').trigger('click')
    expect(titles()).toEqual(['Startcd'])
    expect(open).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(2000)
    expect(titles()).toEqual(['Startcd'])
  })

  it('tells the preview page the name of the selected block with its id, again when the name changes', async () => {
    const { wrapper } = await mountPreview()
    const iframe = wrapper.get('iframe').element
    const post = vi.fn()
    Object.defineProperty(iframe, 'contentWindow', { value: { postMessage: post }, configurable: true })

    await wrapper.setProps({ selectedId: 'b1', selectedLabel: 'Hero' })
    expect(post).toHaveBeenLastCalledWith(
      { type: 'kestrel-preview:selected', id: 'b1', label: 'Hero' },
      window.location.origin,
    )
    await wrapper.setProps({ selectedLabel: 'Banner' })
    expect(post).toHaveBeenLastCalledWith(
      { type: 'kestrel-preview:selected', id: 'b1', label: 'Banner' },
      window.location.origin,
    )
    await wrapper.setProps({ selectedId: null, selectedLabel: undefined })
    expect(post).toHaveBeenLastCalledWith({ type: 'kestrel-preview:selected', id: null }, window.location.origin)
  })

  it('publishes the current state when the pane is opened again', async () => {
    const { wrapper, values } = await mountPreview()
    wrapper.unmount()
    published.snapshots.length = 0

    values.title = 'Changed while closed'
    const reopened = await mountSuspended(BlockPreview, {
      props: { content: [] },
      global: { provide: provideContext(values) },
    })
    onTestFinished(() => reopened.unmount())

    expect(titles()).toEqual(['Changed while closed'])
  })

  it('reloads through the publish path when an image of the page was reframed with its variants rendered, and ignores other images', async () => {
    const framed = (id: string) =>
      boundaryCast<MediaItem>(
        { id, available: true, variantCounts: { done: 2, pending: 0, error: 0, failed: 0 } },
        'host',
      )
    const { wrapper } = await mountPreview([
      boundaryCast<BlockNode>({ id: 'b1', type: 'hero', props: { image: 'img-1' } }, 'host'),
    ])
    const iframe = wrapper.get('iframe').element

    await notifyMediaFramed(framed('img-2'))
    expect(published.snapshots).toHaveLength(0)
    expect(wrapper.get('iframe').element).toBe(iframe)

    await notifyMediaFramed(framed('img-1'))
    expect(titles()).toEqual(['Start'])
    await nextTick()
    expect(wrapper.get('iframe').element).not.toBe(iframe)
    expect(wrapper.get('iframe').attributes('src')).toBe('/_preview/page-1?embed=1')
  })
})
