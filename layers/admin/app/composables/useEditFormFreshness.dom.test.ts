import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import type { StoredRecord } from '../utils/save-conflict'
import { useEditFormFreshness, type UseEditFormFreshnessOptions } from './useEditFormFreshness'

const BASELINE = { title: 'Old', teaser: 'Short' }

function stored(values: Record<string, unknown>, updatedAt = 9): StoredRecord {
  return { row: { id: 'p1', createdAt: 1, updatedAt }, values, updatedAt }
}

async function mountProbe(over: Partial<UseEditFormFreshnessOptions>) {
  const apply = vi.fn()
  const adopt = vi.fn()
  const reload = vi.fn(() => Promise.resolve())
  const options: UseEditFormFreshnessOptions = {
    enabled: () => true,
    dirty: () => false,
    hasSteps: () => false,
    loadedUpdatedAt: () => 2,
    fieldKeys: () => ['title', 'teaser', 'blockAliases'],
    locale: () => 'de',
    baseline: () => BASELINE,
    readStored: () => Promise.resolve(stored({ title: 'New', teaser: 'Short' })),
    apply,
    adopt,
    reload,
    confirmDiscard: () => Promise.resolve(true),
    replacing: (flow) => flow(),
    author: () => Promise.resolve('Alex'),
    failure: (error) => `failed: ${String(error)}`,
    ...over,
  }
  let api: ReturnType<typeof useEditFormFreshness> | undefined
  const Probe = defineComponent({
    setup() {
      api = useEditFormFreshness(options)
      return () => h('div')
    },
  })
  const wrapper = await mountSuspended(Probe, { attachTo: document.body })
  onTestFinished(() => wrapper.unmount())
  if (!api) throw new Error('probe did not mount')
  return { api, apply, adopt, reload, wrapper }
}

async function returnToTab(): Promise<void> {
  document.dispatchEvent(new Event('visibilitychange'))
  await vi.waitFor(() => new Promise((resolve) => setTimeout(resolve, 0)))
}

describe('useEditFormFreshness', () => {
  it('takes a record whose fields hold the same by the comparison of the form for the same version', async () => {
    const { api, adopt } = await mountProbe({
      dirty: () => true,
      equal: (_, a, b) => (a || null) === (b || null),
      baseline: () => ({ ...BASELINE, teaser: '' }),
      readStored: () => Promise.resolve(stored({ ...BASELINE, teaser: null })),
    })
    await api.check()
    expect(adopt).toHaveBeenCalledExactlyOnceWith(9)
    expect(api.change.value).toBeNull()
  })

  it('announces a record stored elsewhere before the form takes it, whether the form is changed or not', async () => {
    for (const dirty of [false, true]) {
      const order: string[] = []
      const { api } = await mountProbe({
        dirty: () => dirty,
        changed: (record) => order.push(`changed ${record.updatedAt}`),
        apply: () => order.push('apply'),
      })

      await api.check()

      expect(order).toEqual(dirty ? ['changed 9'] : ['changed 9', 'apply'])
    }
  })

  it('loads a record stored elsewhere into an unchanged form on return to the tab and says by whom', async () => {
    const { api, apply } = await mountProbe({})

    await returnToTab()

    await vi.waitFor(() => expect(api.change.value).toEqual({ at: 9, author: 'Alex', reloaded: true }))
    expect(apply).toHaveBeenCalledWith(stored({ title: 'New', teaser: 'Short' }))
  })

  it('offers the stored record instead of loading it when the edit was taken back while it was being read', async () => {
    let answer: (record: StoredRecord) => void = () => {}
    let takenBack = false
    const { api, apply, adopt } = await mountProbe({
      hasSteps: () => takenBack,
      readStored: () =>
        new Promise((resolve) => {
          answer = resolve
        }),
    })

    const checked = api.check()
    takenBack = true
    answer(stored({ title: 'New', teaser: 'Short' }))
    await checked

    expect(api.change.value).toEqual({ at: 9, author: 'Alex', reloaded: false })
    expect(apply).not.toHaveBeenCalled()
    expect(adopt).not.toHaveBeenCalled()
  })

  it('takes the newer version for a form with steps and no edits when no field it was read with differs', async () => {
    const follow = vi.fn(() => true)
    const { api, apply, adopt } = await mountProbe({
      hasSteps: () => true,
      follow,
      readStored: () => Promise.resolve(stored(BASELINE)),
    })

    await api.check()

    expect(api.change.value).toBeNull()
    expect(apply).not.toHaveBeenCalled()
    expect(follow).not.toHaveBeenCalled()
    expect(adopt).toHaveBeenCalledExactlyOnceWith(9)
  })

  it('takes the newer version for a changed form when only the block aliases of another language were stored', async () => {
    const aliases = (de: string, en: string) => ({ de: { b1: de }, en: { b1: en } })
    const baseline = { ...BASELINE, blockAliases: aliases('Intro', 'Intro') }
    const { api, adopt } = await mountProbe({
      dirty: () => true,
      baseline: () => baseline,
      readStored: () => Promise.resolve(stored({ ...BASELINE, blockAliases: aliases('Intro', 'Opening') })),
    })

    await api.check()

    expect(api.change.value).toBeNull()
    expect(adopt).toHaveBeenCalledExactlyOnceWith(9)
  })

  it('keeps the edits of a changed form and offers to load the stored record only after asking', async () => {
    const confirmDiscard = vi.fn(() => Promise.resolve(false))
    const { api, apply, adopt, reload } = await mountProbe({ dirty: () => true, confirmDiscard })

    await returnToTab()
    await vi.waitFor(() => expect(api.change.value).toMatchObject({ at: 9, reloaded: false }))
    expect(apply).not.toHaveBeenCalled()
    expect(adopt).not.toHaveBeenCalled()

    await api.reload()
    expect(confirmDiscard).toHaveBeenCalledOnce()
    expect(reload).not.toHaveBeenCalled()

    confirmDiscard.mockResolvedValue(true)
    await api.reload()
    expect(reload).toHaveBeenCalledOnce()
    expect(api.change.value).toBeNull()
  })

  it('keeps the offer and says why when the stored record cannot be loaded', async () => {
    const reload = vi.fn(() => Promise.resolve()).mockRejectedValueOnce('boom')
    const { api } = await mountProbe({ dirty: () => true, reload })
    await api.check()

    await api.reload()

    expect(api.change.value).toMatchObject({ at: 9, reloaded: false, failure: 'failed: boom' })
    expect(api.change.value?.loading).toBeFalsy()
    await api.reload()
    expect(api.change.value).toBeNull()
  })

  it('keeps the reason on screen while it reads again', async () => {
    let answer: () => void = () => {}
    const reload = vi
      .fn(
        () =>
          new Promise<void>((resolve) => {
            answer = resolve
          }),
      )
      .mockRejectedValueOnce('boom')
    const { api } = await mountProbe({ dirty: () => true, reload })
    await api.check()
    await api.reload()

    const retry = api.reload()

    await vi.waitFor(() => expect(api.change.value).toMatchObject({ loading: true, failure: 'failed: boom' }))
    answer()
    await retry
    expect(api.change.value).toBeNull()
  })

  it('starts one read however often the offer is clicked while it runs', async () => {
    let answer: () => void = () => {}
    const reload = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          answer = resolve
        }),
    )
    const confirmDiscard = vi.fn(() => Promise.resolve(true))
    const { api } = await mountProbe({ dirty: () => true, reload, confirmDiscard })
    await api.check()

    const first = api.reload()
    await api.reload()
    await vi.waitFor(() => expect(api.change.value?.loading).toBe(true))
    await api.reload()
    answer()
    await first

    expect(confirmDiscard).toHaveBeenCalledOnce()
    expect(reload).toHaveBeenCalledOnce()
  })

  it('keeps the edits of a changed form and takes the newer version when no field it was read with differs', async () => {
    const { api, apply, adopt } = await mountProbe({
      dirty: () => true,
      readStored: () => Promise.resolve(stored(BASELINE)),
    })

    await api.check()

    expect(api.change.value).toBeNull()
    expect(apply).not.toHaveBeenCalled()
    expect(adopt).toHaveBeenCalledExactlyOnceWith(9)
  })

  it('does nothing for an unchanged record, while it may not check, and when the read fails', async () => {
    const unchanged = await mountProbe({ readStored: () => Promise.resolve(stored(BASELINE, 2)) })
    await unchanged.api.check()
    expect(unchanged.api.change.value).toBeNull()

    const readStored = vi.fn(() => Promise.resolve(stored({ title: 'New' })))
    const disabled = await mountProbe({ enabled: () => false, readStored })
    await disabled.api.check()
    expect(readStored).not.toHaveBeenCalled()

    const failing = await mountProbe({ readStored: () => Promise.reject(new Error('offline')) })
    await failing.api.check()
    expect(failing.api.change.value).toBeNull()
    expect(failing.apply).not.toHaveBeenCalled()
  })

  it('stops listening once the editor is gone', async () => {
    const readStored = vi.fn(() => Promise.resolve(null))
    const { wrapper } = await mountProbe({ readStored })
    wrapper.unmount()

    await returnToTab()

    expect(readStored).not.toHaveBeenCalled()
  })
})
