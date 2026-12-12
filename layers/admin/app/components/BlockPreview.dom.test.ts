import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { computed, nextTick, reactive, ref } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { PreviewSnapshot } from '#kestrel-core/app/utils/preview-channel'
import { editorFormContextKey, type EditorFormContext } from '../utils/editor-form-context'
import BlockPreview from './BlockPreview.vue'

const published = vi.hoisted(() => ({ snapshots: [] as unknown[] }))

vi.mock('#kestrel-core/app/utils/preview-channel', async (importOriginal) => {
  const original = await importOriginal<typeof import('#kestrel-core/app/utils/preview-channel')>()
  return { ...original, publishPreview: (_key: string, snapshot: unknown) => { published.snapshots.push(snapshot) } }
})

function titles(): unknown[] {
  return published.snapshots.map((snapshot) => boundaryCast<PreviewSnapshot>(snapshot, 'json').document.title)
}

async function mountPreview() {
  const values = reactive<Record<string, unknown>>({ title: 'Start', slug: 'start' })
  const ctx = {
    values,
    locale: ref('en'),
    pageFieldsBindings: computed(() => ({ id: 'page-1', collection: 'pages', fields: { title: {}, slug: {} } })),
  }
  const wrapper = await mountSuspended(BlockPreview, {
    props: { content: [] },
    global: { provide: { [editorFormContextKey]: boundaryCast<EditorFormContext>(ctx, 'host') } },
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

  it('keeps updating the preview while typing goes on, and renders the last state when it stops', async () => {
    const { values } = await mountPreview()

    await type(values, 'x'.repeat(30), 100)
    const during = published.snapshots.length
    expect(during).toBeGreaterThanOrEqual(2)
    expect(during).toBeLessThanOrEqual(3)

    vi.advanceTimersByTime(300)
    expect(titles().at(-1)).toBe(`Start${'x'.repeat(30)}`)
  })

  it('publishes a pending change when the preview closes, so nothing typed is lost', async () => {
    const { wrapper, values } = await mountPreview()

    await type(values, 'yz', 10)
    expect(published.snapshots).toHaveLength(0)
    wrapper.unmount()

    expect(titles()).toEqual(['Startyz'])
  })
})
