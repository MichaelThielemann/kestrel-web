import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import type { AdminSchema, TransferJob, TransferReportItem } from '#kestrel-admin/types/api'
import { setResponseStatus } from 'h3'
import { en } from '../i18n/en'
import { useSchema } from './useSchema'
import { useTransferImport } from './useTransferImport'
import { plainText } from '../utils/display-text'
import { useTransferTracker } from './useTransferTracker'

mockNuxtImport('useUploadTransport', () => () => () => Promise.resolve({}))

const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: [],
  capabilities: {
    createTransferUpload: { method: 'POST', path: '/admin/transfer/uploads' },
    stageTransfer: { method: 'POST', path: '/admin/transfer/uploads/:id/stage' },
    readTransferJob: { method: 'GET', path: '/admin/transfer/jobs/:id' },
    readTransferReport: { method: 'GET', path: '/admin/transfer/jobs/:id/report' },
  },
}

function job(changes: Partial<TransferJob>): TransferJob {
  return {
    id: 'job-1', kind: 'import', phase: 'staged', size: 1, received: 1, parts: 1, failure: null, createdAt: 1, expiresAt: 2, manifest: null, notChecked: [],
    counts: null, mode: null, conflictMode: null, includeBroken: false, removeHiddenBlocks: false, omitHiddenBlocks: false, hiddenBlocks: null, wave: null, step: null,
    summary: null, overwrite: null, broken: null, omittableBlockFields: null, blocking: null, stopBlocked: null, finishedAt: null, incomplete: null,
    ...changes,
  }
}

function held<T>() {
  let release: (value: T) => void = () => {}
  const answer = new Promise<T>((resolve) => { release = resolve })
  return { answer, release }
}

const unregister: (() => void)[] = []
let creates: ReturnType<typeof held<TransferJob>>[] = []
let requested = 0

beforeEach(async () => {
  creates = []
  requested = 0
  unregister.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
  unregister.push(registerEndpoint('/api/admin/transfer/uploads', {
    method: 'POST',
    handler: () => {
      requested += 1
      const next = held<TransferJob>()
      creates.push(next)
      return next.answer
    },
  }))
  for (const id of ['job-1', 'job-2']) {
    unregister.push(registerEndpoint(`/api/admin/transfer/uploads/${id}/stage`, { method: 'POST', handler: () => job({ id }) }))
  }
  await useSchema().load()
})

afterEach(() => {
  unregister.splice(0).forEach((stop) => stop())
  useTransferTracker().track(null)
  useSchema().clear()
})

async function mountImport() {
  let api: ReturnType<typeof useTransferImport> | undefined
  const wrapper = await mountSuspended(defineComponent({
    setup() {
      api = useTransferImport((area) => area)
      return () => h('div')
    },
  }))
  if (!api) throw new Error('expected the composable to run during setup')
  api.file.value = new File(['x'], 'site.zip')
  return { wrapper, api }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 50))

describe('useTransferImport upload answers', () => {
  it('follows a new import although the followed id was cleared while it was being created', async () => {
    useTransferTracker().track('expired')
    useTransferTracker().job.value = job({ id: 'expired', phase: 'cancelled' })
    const { wrapper, api } = await mountImport()
    const done = api.upload()
    await vi.waitFor(() => expect(creates).toHaveLength(1))
    useTransferTracker().track(null)
    creates[0]?.release(job({ id: 'job-1' }))
    await done

    expect(useTransferTracker().id.value).toBe('job-1')
    wrapper.unmount()
  })

  it('does not track an upload the editor left during its first request', async () => {
    const { wrapper, api } = await mountImport()
    const done = api.upload()
    await vi.waitFor(() => expect(creates).toHaveLength(1))
    wrapper.unmount()
    creates[0]?.release(job({ id: 'job-1' }))
    await done

    expect(useTransferTracker().id.value).toBeNull()
  })

  it('asks for nothing when the editor left while the file was being read', async () => {
    const { wrapper, api } = await mountImport()
    const done = api.upload()
    wrapper.unmount()
    await settle()
    creates[0]?.release(job({ id: 'job-1' }))
    await done

    expect(requested).toBe(0)
  })

  it('follows the import started after leaving and coming back, not the abandoned one', async () => {
    const first = await mountImport()
    const abandoned = first.api.upload()
    await vi.waitFor(() => expect(creates).toHaveLength(1))
    first.wrapper.unmount()

    const second = await mountImport()
    const started = second.api.upload()
    await vi.waitFor(() => expect(creates).toHaveLength(2))
    creates[0]?.release(job({ id: 'job-1' }))
    await abandoned
    creates[1]?.release(job({ id: 'job-2' }))
    await started

    expect(useTransferTracker().id.value).toBe('job-2')
    expect(second.api.uploading.value).toBe(false)
    second.wrapper.unmount()
  })

  it('keeps showing the upload started after a discarded one has ended', async () => {
    const { wrapper, api } = await mountImport()
    const discarded = api.upload()
    await vi.waitFor(() => expect(creates).toHaveLength(1))
    api.reset()
    api.file.value = new File(['y'], 'other.zip')
    const started = api.upload()
    await vi.waitFor(() => expect(creates).toHaveLength(2))
    creates[0]?.release(job({ id: 'job-1' }))
    await discarded

    expect(api.uploading.value).toBe(true)
    creates[1]?.release(job({ id: 'job-2' }))
    await started
    expect(useTransferTracker().id.value).toBe('job-2')
    wrapper.unmount()
  })
})

describe('useTransferImport late report', () => {
  const problem: TransferReportItem = { entry: 1, area: 'content', collection: 'pages', locale: 'en', label: 'Old page', check: 'invalid', outcome: null, reason: null, failure: null, notes: [], problems: {}, attempts: 0, passes: ['check'], sourceId: null, targetId: null, overwrite: null }

  it.each([
    ['rows', () => ({ items: [problem], total: 1 })],
    ['an error', () => { throw new Error('unavailable') }],
  ])('puts no %s of a discarded import into the next one', async (_what, answer) => {
    const gate = held<null>()
    let asked = 0
    unregister.push(registerEndpoint('/api/admin/transfer/jobs/job-1/report', {
      method: 'GET',
      handler: async () => {
        asked += 1
        await gate.answer
        return answer()
      },
    }))
    useTransferTracker().track('job-1')
    useTransferTracker().job.value = job({ phase: 'checked' })
    const { wrapper, api } = await mountImport()
    await vi.waitFor(() => expect(asked).toBe(1))
    api.reset()
    useTransferTracker().track('job-2')
    useTransferTracker().job.value = job({ id: 'job-2' })
    gate.release(null)
    await settle()

    expect(api.items.value).toEqual([])
    expect(api.reportTotal.value).toBe(0)
    expect(api.error.value).toBeNull()
    wrapper.unmount()
  })
})

describe('useTransferImport upload refused as too large', () => {
  const refuse = (body: Record<string, unknown>) => unregister.push(registerEndpoint('/api/admin/transfer/uploads', {
    method: 'POST',
    handler: (event) => {
      setResponseStatus(event, 413)
      return body
    },
  }))

  it('names the limit kestrel names and what to do', async () => {
    refuse({ error: 'transfer/default: too large', code: 'PAYLOAD_TOO_LARGE', details: { reason: 'limit', limit: 'maxArchiveBytes' } })
    const { wrapper, api } = await mountImport()
    await api.upload()

    expect(api.error.value).toEqual({ message: en['transfer.limit.maxArchiveBytes'], fix: en['transfer.limit.maxArchiveBytes.fix'] })
    wrapper.unmount()
  })

  it('says only that the file is too large for an answer without a reason, as a proxy writes it', async () => {
    refuse({})
    const { wrapper, api } = await mountImport()
    await api.upload()

    expect(api.error.value).toBe(en['transfer.error.tooLarge'])
    wrapper.unmount()
  })
})

describe('useTransferImport that cannot read the state of a running import', () => {
  afterEach(() => vi.useRealTimers())

  it('asks less and less often, says so, and returns to the usual pace after an answer', async () => {
    let reads = 0
    let down = true
    unregister.push(registerEndpoint('/api/admin/transfer/jobs/job-1', {
      method: 'GET',
      handler: (event) => {
        reads += 1
        if (down) {
          setResponseStatus(event, 501)
          return {}
        }
        return job({ phase: 'importing' })
      },
    }))
    useTransferTracker().track('job-1')
    useTransferTracker().job.value = job({ phase: 'importing' })
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const { wrapper, api } = await mountImport()
    const pass = async (ms: number) => {
      const before = reads
      await vi.advanceTimersByTimeAsync(ms - 200)
      expect(reads).toBe(before)
      await vi.advanceTimersByTimeAsync(200)
      await vi.waitFor(() => expect(reads).toBeGreaterThan(before))
      await vi.advanceTimersByTimeAsync(20)
    }

    await pass(1500)
    expect(api.unreachable.value).toBeNull()
    for (const delay of [3000, 6000, 12_000, 24_000, 30_000, 30_000]) await pass(delay)
    expect(plainText(api.unreachable.value!)).toContain(en['transfer.error.load'])

    down = false
    await api.readNow()
    expect(api.unreachable.value).toBeNull()
    await pass(1500)
    wrapper.unmount()
  })
})
