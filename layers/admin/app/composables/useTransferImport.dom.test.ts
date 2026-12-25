import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import type { AdminSchema, TransferJob, TransferReportItem } from '#kestrel-admin/types/api'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import { setResponseStatus } from 'h3'
import { en } from '../i18n/en'
import { useSchema } from './useSchema'
import { useTransferImport } from './useTransferImport'
import { plainText, technicalOf } from '../utils/display-text'
import { useTransferTracker } from './useTransferTracker'
import type { UploadRequestOptions } from './useUploadTransport'

const { transport } = vi.hoisted(() => {
  const transport: { send: (path: string, body: FormData, options: UploadRequestOptions) => Promise<unknown> } = { send: () => Promise.resolve({}) }
  return { transport }
})
mockNuxtImport('useUploadTransport', () => () => (route: { path: string }, body: FormData, options: UploadRequestOptions) => transport.send(route.path, body, options))

const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: [],
  capabilities: {
    createTransferUpload: { method: 'POST', path: '/admin/transfer/uploads' },
    stageTransfer: { method: 'POST', path: '/admin/transfer/uploads/:id/stage' },
    uploadTransferPart: { method: 'POST', path: '/admin/transfer/uploads/:id/parts' },
    readTransferJob: { method: 'GET', path: '/admin/transfer/jobs/:id' },
    readTransferReport: { method: 'GET', path: '/admin/transfer/jobs/:id/report' },
    cancelTransferJob: { method: 'POST', path: '/admin/transfer/jobs/:id/cancel' },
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

describe('useTransferImport while the server is busy', () => {
  const MIB = 1024 * 1024
  const busy = () => new ApiError(503, 'request body not accepted', 'TRANSIENT', true, undefined, undefined, { reason: 'body-budget', pot: 'files', retryAfterSeconds: 5 })
  let accepted: { index: number, size: number }[] = []
  let refuse: (index: number, options: UploadRequestOptions) => Promise<void> = () => Promise.resolve()

  const upload = () => {
    const received = accepted.reduce((sum, part) => sum + part.size, 0)
    return job({ phase: received === 9 * MIB ? 'uploaded' : 'uploading', size: 9 * MIB, received, parts: accepted.length })
  }

  beforeEach(() => {
    accepted = []
    refuse = () => Promise.resolve()
    unregister.push(registerEndpoint('/api/limits', { method: 'GET', handler: () => ({ maxUploadBytes: null }) }))
    unregister.push(registerEndpoint('/api/admin/transfer/jobs/job-1', { method: 'GET', handler: upload }))
    transport.send = async (_path, body, options) => {
      const index = Number(body.get('part'))
      const file = body.get('file')
      await refuse(index, options)
      if (index !== accepted.length) throw new ApiError(409, 'out of order', 'CONFLICT', false, undefined, undefined, { reason: 'order' })
      accepted.push({ index, size: file instanceof File ? file.size : 0 })
      return upload()
    }
  })

  afterEach(() => { transport.send = () => Promise.resolve({}) })

  async function begin() {
    const { wrapper, api } = await mountImport()
    api.file.value = new File([new Uint8Array(9 * MIB)], 'site.zip')
    const done = api.upload()
    await vi.waitFor(() => expect(creates).toHaveLength(1))
    creates[0]?.release(upload())
    return { wrapper, api, done }
  }

  const everyPartOnce = [{ index: 0, size: 4 * MIB }, { index: 1, size: 4 * MIB }, { index: 2, size: MIB }]

  it('shows the repeat of a part with the bytes before it, and stores each part once', async () => {
    let goOn: () => void = () => undefined
    refuse = (index, options) => {
      if (index !== 1) return Promise.resolve()
      options.onProgress?.({ loaded: 4 * MIB, total: 4 * MIB, percent: 100 })
      options.onBusy?.({ attempt: 1, attempts: 5, waiting: true })
      return new Promise((resolve) => { goOn = resolve })
    }
    const { wrapper, api, done } = await begin()
    await vi.waitFor(() => expect(api.repeat.value).toEqual({ attempt: 1, attempts: 5, waiting: true }))
    expect(api.sent.value).toBe(4 * MIB)
    goOn()
    await done

    expect(accepted).toEqual(everyPartOnce)
    expect([api.repeat.value, api.error.value, api.step.value]).toEqual([null, null, 'staged'])
    wrapper.unmount()
  })

  it('says that the server was busy once every repeat was refused, and goes on with the next part instead of opening another upload', async () => {
    refuse = (index) => (index === 1 ? Promise.reject(busy()) : Promise.resolve())
    const { wrapper, api, done } = await begin()
    await done
    expect(api.error.value).toMatchObject({ message: `${en['transfer.error.upload']} ${en['upload.busy.failed']}`, fix: en['transfer.upload.busyFix'] })
    expect([api.step.value, api.repeat.value]).toEqual(['choose', null])

    refuse = () => Promise.resolve()
    await api.upload()
    expect(accepted).toEqual(everyPartOnce)
    expect([requested, api.step.value, api.error.value]).toEqual([1, 'staged', null])
    wrapper.unmount()
  })

  it('stops an upload that waits and goes on where it stopped', async () => {
    refuse = (index, options) => (index !== 1 ? Promise.resolve() : new Promise((_resolve, reject) => {
      options.onBusy?.({ attempt: 1, attempts: 5, waiting: true })
      options.signal?.addEventListener('abort', () => reject(new ApiError(0, 'Upload aborted', 'ABORTED', false)))
    }))
    const { wrapper, api, done } = await begin()
    await vi.waitFor(() => expect(api.repeat.value).not.toBeNull())
    api.stopUpload()
    await done
    expect([api.step.value, api.stopped.value, api.repeat.value, api.error.value, api.file.value?.name]).toEqual(['choose', true, null, null, 'site.zip'])

    refuse = () => Promise.resolve()
    await api.upload()
    expect(accepted).toEqual(everyPartOnce)
    expect([requested, api.stopped.value, api.step.value]).toEqual([1, false, 'staged'])
    wrapper.unmount()
  })

  it('opens another upload for another file, and when the server removed the first one', async () => {
    refuse = (index) => (index === 1 ? Promise.reject(busy()) : Promise.resolve())
    const { wrapper, api, done } = await begin()
    await done
    unregister.push(registerEndpoint('/api/admin/transfer/jobs/job-1', {
      method: 'GET',
      handler: (event) => {
        setResponseStatus(event, 404)
        return { code: 'NOT_FOUND', error: 'gone', runId: 'r1' }
      },
    }))
    refuse = () => Promise.resolve()
    accepted = []
    const again = api.upload()
    await vi.waitFor(() => expect(creates).toHaveLength(2))
    creates[1]?.release(upload())
    await again
    expect(accepted).toEqual(everyPartOnce)

    api.file.value = new File([new Uint8Array(1)], 'other.zip')
    const other = api.upload()
    await vi.waitFor(() => expect(creates).toHaveLength(3))
    creates[2]?.release(job({ id: 'job-2', phase: 'uploading', size: 1, received: 0, parts: 0 }))
    accepted = []
    await other
    expect(accepted).toEqual([{ index: 0, size: 1 }])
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

    expect(api.error.value).toEqual({ message: `${en['transfer.error.upload']} ${en['transfer.limit.maxArchiveBytes']}`, fix: en['transfer.limit.maxArchiveBytes.fix'] })
    wrapper.unmount()
  })

  it('keeps what failed and the error id of a server failure with a known cause', async () => {
    unregister.push(registerEndpoint('/api/admin/transfer/uploads', {
      method: 'POST',
      handler: (event) => {
        setResponseStatus(event, 500)
        return { error: 'disk full', code: 'INTERNAL', retryable: false, details: { reason: 'storage-full' } }
      },
    }))
    const { wrapper, api } = await mountImport()
    await api.upload()

    const said = plainText(api.error.value ?? '')
    expect(said).toContain(`${en['transfer.error.upload']} `)
    expect(technicalOf(api.error.value ?? '').map((part) => part.errorId)).toEqual([expect.stringMatching(/./)])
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
    expect(plainText(api.unreachable.value!)).toContain(en['transfer.error.state'])

    down = false
    await api.readNow()
    expect(api.unreachable.value).toBeNull()
    await pass(1500)
    wrapper.unmount()
  })
})

describe('useTransferImport polling of a followed import', () => {
  let reads = 0
  let answer: 'running' | 'down' | 'gone' = 'running'
  let hidden = false
  let gate: Promise<null> | null = null
  let status = 501

  beforeEach(() => {
    reads = 0
    answer = 'running'
    hidden = false
    gate = null
    status = 501
    vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden)
    for (const id of ['job-1', 'job-2']) {
      unregister.push(registerEndpoint(`/api/admin/transfer/jobs/${id}`, {
        method: 'GET',
        handler: async (event) => {
          reads += 1
          if (gate) await gate
          if (answer === 'running') return job({ id, phase: 'importing' })
          setResponseStatus(event, answer === 'gone' ? 404 : status)
          return answer === 'gone' ? { code: 'NOT_FOUND', message: 'gone' } : {}
        },
      }))
    }
    unregister.push(registerEndpoint('/api/admin/transfer/jobs/job-1/cancel', {
      method: 'POST',
      handler: (event) => {
        setResponseStatus(event, 501)
        return {}
      },
    }))
    useTransferTracker().track('job-1')
    useTransferTracker().job.value = job({ phase: 'importing' })
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  })

  const leaves: (() => void)[] = []
  async function mounted() {
    const view = await mountImport()
    let left = false
    const leave = () => {
      if (!left) view.wrapper.unmount()
      left = true
    }
    leaves.push(leave)
    return { api: view.api, leave }
  }

  afterEach(() => {
    leaves.splice(0).forEach((leave) => leave())
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  const next = async (ms: number) => {
    const before = reads
    await vi.advanceTimersByTimeAsync(ms - 200)
    expect(reads).toBe(before)
    await vi.advanceTimersByTimeAsync(200)
    await vi.waitFor(() => expect(reads).toBeGreaterThan(before))
    await vi.advanceTimersByTimeAsync(20)
  }
  const visibility = (value: boolean) => {
    hidden = value
    document.dispatchEvent(new Event('visibilitychange'))
  }

  it('forgets the failures of an import that is gone before it follows a new upload', async () => {
    answer = 'down'
    const { api } = await mounted()
    await next(1500)
    await next(3000)
    await vi.waitFor(() => expect(api.unreachable.value).not.toBeNull())
    answer = 'gone'
    await next(6000)
    await vi.waitFor(() => expect(useTransferTracker().id.value).toBeNull())

    answer = 'running'
    const done = api.upload()
    await vi.waitFor(() => expect(creates).toHaveLength(1))
    creates[0]?.release(job({ id: 'job-2' }))
    await done
    useTransferTracker().job.value = job({ id: 'job-2', phase: 'importing' })

    expect(api.unreachable.value).toBeNull()
    await next(1500)
  })

  it('asks nothing while the page is hidden, reads on return and stops listening with the view', async () => {
    const { leave } = await mounted()

    visibility(true)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(reads).toBe(0)
    visibility(false)
    await vi.waitFor(() => expect(reads).toBe(1))
    await next(1500)

    leave()
    visibility(false)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(reads).toBe(2)
  })

  it('says that a read runs and sends no second one', async () => {
    const answered = held<null>()
    gate = answered.answer
    const { api } = await mounted()

    const first = api.readNow()
    await vi.waitFor(() => expect(reads).toBe(1))
    expect(api.reading.value).toBe(true)
    await api.readNow()
    expect(reads).toBe(1)

    answered.release(null)
    await first
    expect(api.reading.value).toBe(false)
  })

  it('goes on polling after a cancel the server did not take', async () => {
    const { api } = await mounted()

    await api.cancel()

    expect(api.error.value).not.toBeNull()
    await next(1500)
  })

  it('shows the cause and error id of the latest failure', async () => {
    answer = 'down'
    const { api } = await mounted()
    await next(1500)
    await next(3000)
    await vi.waitFor(() => expect(api.unreachable.value).not.toBeNull())
    const first = technicalOf(api.unreachable.value!)

    await next(6000)

    await vi.waitFor(() => expect(technicalOf(api.unreachable.value!)).not.toEqual(first))
  })

  it('says a refusal at once, offers nothing and asks no more', async () => {
    answer = 'down'
    status = 403
    const { api } = await mounted()

    await next(1500)
    await vi.waitFor(() => expect(api.unreachable.value).not.toBeNull())
    expect(api.refused.value).toBe(true)
    expect(plainText(api.unreachable.value!)).not.toContain(en['transfer.error.retrying'])
    visibility(true)
    visibility(false)
    await vi.advanceTimersByTimeAsync(120_000)

    expect(reads).toBe(1)
  })

  it('gives a read that hangs up after 30 s and goes on', async () => {
    const never = held<null>()
    gate = never.answer
    const { api } = await mounted()
    const hanging = api.readNow()
    await vi.waitFor(() => expect(reads).toBe(1))

    await vi.advanceTimersByTimeAsync(30_000)
    await hanging

    expect(api.reading.value).toBe(false)
    gate = null
    await next(3000)
    never.release(null)
  })
})
