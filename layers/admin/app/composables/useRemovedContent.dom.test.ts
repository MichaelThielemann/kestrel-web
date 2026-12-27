import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, h, nextTick, reactive, ref } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { AgreedParts } from '../utils/undeclared-consent'
import type { Question } from './useConfirmQuestion'
import { useRemovedContent, type UseRemovedContentOptions } from './useRemovedContent'

const cta = { type: 'object', properties: { url: { type: 'string' } }, additionalProperties: false }
const fields = boundaryCast<ReturnType<UseRemovedContentOptions['schema']>['fields']>(
  { cta: { type: 'cta', schema: cta }, more: { type: 'cta', schema: cta } },
  'host',
)
const LOST = { url: '/a', icon: 'arrow' }
const CLEAN = { url: '/a' }

const mounted: { unmount: () => void }[] = []
afterEach(() => {
  mounted.splice(0).forEach((wrapper) => wrapper.unmount())
})

async function removed({
  stored,
  form = stored,
  page,
  writesCopy = false,
}: {
  stored: Record<string, unknown>
  form?: Record<string, unknown>
  page?: Record<string, unknown>
  writesCopy?: boolean
}) {
  const values = reactive<Record<string, unknown>>({ ...form })
  const baseline = ref(stored)
  const revision = ref(0)
  const canUndo = ref(false)
  const ask = vi.fn<(question: Question) => Promise<boolean>>(() => Promise.resolve(true))
  let content: ReturnType<typeof useRemovedContent> | undefined
  mounted.push(
    await mountSuspended({
      setup() {
        content = useRemovedContent({
          t: (key, params) => (params === undefined ? key : `${key} ${JSON.stringify(params)}`),
          lang: () => 'en',
          ask,
          stored: ref(true),
          baseline,
          values,
          valuesRevision: revision,
          schema: () => ({ fields, blocks: [], fieldTypes: {} }),
          blocksField: computed(() => ''),
          rowMemory: new Map(),
          blockOrigins: new Map(),
          open: () => true,
          writtenKeys: () => Object.keys(values),
          published: () => (writesCopy ? (page ?? stored) : null),
          replaced: () => page ?? (writesCopy ? stored : baseline.value),
          online: () => true,
          keepsVersions: () => false,
          canRestore: () => Promise.resolve(false),
          canUndo: () => canUndo.value,
        })
        return () => h('div')
      },
    }),
  )
  if (content === undefined) throw new Error('not set up')
  const change = async (next: Record<string, unknown>, undo: boolean) => {
    Object.assign(values, next)
    revision.value += 1
    canUndo.value = undo
    await nextTick()
  }
  return { content, ask, change, baseline }
}

const agreedTo = (answer: boolean | AgreedParts): AgreedParts => {
  if (typeof answer === 'boolean') throw new Error('nothing was agreed to')
  return answer
}

describe('the stored parts a yes before a save covers', () => {
  it('are the ones the question named, and no others', async () => {
    const { content, ask } = await removed({ stored: { cta: LOST, more: LOST }, form: { cta: LOST, more: CLEAN } })
    const agreed = agreedTo(await content.confirmRemoval(false))
    expect(ask).toHaveBeenCalledOnce()
    expect(ask.mock.calls[0]?.[0].warning?.[1]).toHaveLength(2)
    expect(content.agreedNumber(agreed, { cta: CLEAN, more: CLEAN })).toBe(2)
    expect(content.agreedNumber(agreed, { cta: CLEAN })).toBeUndefined()
  })

  it('are asked for in every save, and once in the one they were agreed to in', async () => {
    const { content, ask } = await removed({ stored: { cta: LOST } })
    const agreed = agreedTo(await content.confirmRemoval(false))
    expect(await content.confirmRemoval(false, agreed)).toBe(agreed)
    expect(ask).toHaveBeenCalledOnce()
    await content.confirmRemoval(false)
    expect(ask).toHaveBeenCalledTimes(2)
  })

  it('are asked for again in the same save once others are stored', async () => {
    const { content, ask, baseline, change } = await removed({ stored: { cta: LOST } })
    const agreed = agreedTo(await content.confirmRemoval(false))
    baseline.value = { cta: { url: '/a', icon: 'dot' } }
    await change({ cta: { url: '/a', icon: 'dot' } }, false)
    ask.mockResolvedValueOnce(false)
    expect(await content.confirmRemoval(false, agreed)).toBe(false)
    expect(ask).toHaveBeenCalledTimes(2)
  })

  it('are none where nothing without a field goes', async () => {
    const { content, ask } = await removed({ stored: { cta: CLEAN } })
    expect(await content.confirmRemoval(false)).toBe(true)
    expect(ask).not.toHaveBeenCalled()
  })

  it('cover the publishing of the working copy that save has written', async () => {
    const { content, baseline } = await removed({ stored: { cta: LOST, more: LOST }, writesCopy: true })
    const agreed = agreedTo(await content.confirmRemoval(true))
    baseline.value = { cta: CLEAN, more: CLEAN }
    expect(content.agreedToPublish(agreed)).toBe(2)
  })

  it('do not cover it when the working copy had lost another part before, which the question did not name', async () => {
    const { content, baseline } = await removed({
      stored: { cta: LOST, more: CLEAN },
      page: { cta: LOST, more: LOST },
      writesCopy: true,
    })
    const agreed = agreedTo(await content.confirmRemoval(true))
    baseline.value = { cta: CLEAN, more: CLEAN }
    expect(content.agreedToPublish(agreed)).toBeUndefined()
  })
})

describe('what is stored without a field and no longer in the form', () => {
  it('is known however it went, and brought back by an undo only when one can', async () => {
    const { content, change } = await removed({ stored: { cta: LOST, more: LOST }, form: { cta: CLEAN, more: LOST } })
    expect(content.missing.value.map(({ pointer }) => pointer)).toEqual(['/cta/icon'])
    await nextTick()
    await change({ cta: { url: '/b' } }, true)
    expect(content.undoable.value).toBe(false)
    await change({ more: CLEAN }, true)
    expect(content.missing.value).toHaveLength(2)
    expect(content.undoable.value).toBe(true)
  })
})
