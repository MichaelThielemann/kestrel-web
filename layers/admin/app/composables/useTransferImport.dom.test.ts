import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import type { AdminSchema, TransferJob, TransferReportItem } from '#kestrel-admin/types/api'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import { readBody, setResponseStatus, type H3Event } from 'h3'
import { en } from '../i18n/en'
import { useSchema } from './useSchema'
import { useTransferImport } from './useTransferImport'
import { plainText, technicalOf } from '../utils/display-text'
import { useTransferTracker } from './useTransferTracker'
import type { UploadRequestOptions } from './useUploadTransport'

const { transport } = vi.hoisted(() => {
  const transport: { send: (path: string, body: FormData, options: UploadRequestOptions) => Promise<unknown> } = {
    send: () => Promise.resolve({}),
  }
  return { transport }
})
mockNuxtImport(
  'useUploadTransport',
  () => () => (route: { path: string }, body: FormData, options: UploadRequestOptions) =>
    transport.send(route.path, body, options),
)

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
    checkTransferJob: { method: 'POST', path: '/admin/transfer/jobs/:id/check' },
    confirmTransferJob: { method: 'POST', path: '/admin/transfer/jobs/:id/confirm' },
  },
}

function job(changes: Partial<TransferJob>): TransferJob {
  return {
    id: 'job-1',
    kind: 'import',
    phase: 'staged',
    size: 1,
    received: 1,
    parts: 1,
    failure: null,
    createdAt: 1,
    expiresAt: 2,
    manifest: null,
    notChecked: [],
    counts: null,
    mode: null,
    conflictMode: null,
    includeBroken: false,
    removeHiddenBlocks: false,
    removeUndeclared: false,
    undeclared: null,
    omitHiddenBlocks: false,
    hiddenBlocks: null,
    wave: null,
    step: null,
    summary: null,
    overwrite: null,
    broken: null,
    omittableBlockFields: null,
    blocking: null,
    stopBlocked: null,
    finishedAt: null,
    incomplete: null,
    ...changes,
  }
}

function held<T>() {
  let release: (value: T) => void = () => {}
  const answer = new Promise<T>((resolve) => {
    release = resolve
  })
  return { answer, release }
}

const unregister: (() => void)[] = []
let creates: ReturnType<typeof held<TransferJob>>[] = []
let requested = 0

beforeEach(async () => {
  creates = []
  requested = 0
  unregister.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
  unregister.push(
    registerEndpoint('/api/admin/transfer/uploads', {
      method: 'POST',
      handler: () => {
        requested += 1
        const next = held<TransferJob>()
        creates.push(next)
        return next.answer
      },
    }),
  )
  for (const id of ['job-1', 'job-2', 'job-3']) {
    unregister.push(
      registerEndpoint(`/api/admin/transfer/uploads/${id}/stage`, { method: 'POST', handler: () => job({ id }) }),
    )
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
  const wrapper = await mountSuspended(
    defineComponent({
      setup() {
        api = useTransferImport((area) => area)
        return () => h('div')
      },
    }),
  )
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

interface OpenUpload {
  id: string
  size: number
  sha256: string
  parts: number[]
  phase: TransferJob['phase']
}

describe('useTransferImport and the uploads the server keeps', () => {
  const MIB = 1024 * 1024
  const LIMIT = 2
  const busy = () =>
    new ApiError(503, 'request body not accepted', 'TRANSIENT', true, undefined, undefined, {
      reason: 'body-budget',
      pot: 'files',
      retryAfterSeconds: 5,
    })
  let uploads: OpenUpload[] = []
  let requests: string[] = []
  let refuse: (index: number, options: UploadRequestOptions) => Promise<void> = () => Promise.resolve()

  const receivedOf = (upload: OpenUpload) => upload.parts.reduce((sum, size) => sum + size, 0)
  const view = (upload: OpenUpload) =>
    job({
      id: upload.id,
      phase: upload.phase,
      size: upload.size,
      received: receivedOf(upload),
      parts: upload.parts.length,
      expiresAt: Date.now() + 86_400_000,
    })
  const isOpen = (upload: OpenUpload) => upload.phase === 'uploading' || upload.phase === 'uploaded'
  const accept = (upload: OpenUpload, size: number) => {
    upload.parts.push(size)
    if (receivedOf(upload) === upload.size) upload.phase = 'uploaded'
  }

  beforeEach(() => {
    uploads = []
    requests = []
    refuse = () => Promise.resolve()
    unregister.push(registerEndpoint('/api/limits', { method: 'GET', handler: () => ({ maxUploadBytes: null }) }))
    unregister.push(
      registerEndpoint('/api/admin/transfer/uploads', {
        method: 'POST',
        handler: async (event) => {
          const body = await readBody<{ size: number; sha256: string }>(event)
          const same = uploads.find(
            (upload) => isOpen(upload) && upload.size === body.size && upload.sha256 === body.sha256,
          )
          if (same) {
            requests.push(`${same.id} again`)
            return view(same)
          }
          if (uploads.filter(isOpen).length >= LIMIT) {
            setResponseStatus(event, 409)
            return {
              error: 'too many',
              code: 'CONFLICT',
              runId: 'r1',
              details: {
                reason: 'too-many-uploads',
                limit: 'maxOpenUploads',
                uploads: uploads.filter(isOpen).map((upload) => ({
                  id: upload.id,
                  size: upload.size,
                  received: receivedOf(upload),
                  createdAt: 1,
                  expiresAt: 2,
                })),
              },
            }
          }
          const opened: OpenUpload = {
            id: `job-${uploads.length + 1}`,
            size: body.size,
            sha256: body.sha256,
            parts: [],
            phase: 'uploading',
          }
          uploads.push(opened)
          requests.push(`${opened.id} opened`)
          return view(opened)
        },
      }),
    )
    for (const id of ['job-1', 'job-2', 'job-3']) {
      const answer = (event: H3Event, what: (upload: OpenUpload) => TransferJob) => {
        const upload = uploads.find((found) => found.id === id)
        if (upload) return what(upload)
        setResponseStatus(event, 404)
        return { code: 'NOT_FOUND', error: 'gone', runId: 'r1' }
      }
      unregister.push(
        registerEndpoint(`/api/admin/transfer/jobs/${id}`, { method: 'GET', handler: (event) => answer(event, view) }),
      )
      unregister.push(
        registerEndpoint(`/api/admin/transfer/jobs/${id}/cancel`, {
          method: 'POST',
          handler: (event) =>
            answer(event, (upload) => {
              requests.push(`${id} cancelled`)
              upload.phase = 'cancelled'
              return view(upload)
            }),
        }),
      )
    }
    transport.send = async (path, body, options) => {
      const upload = uploads.find((found) => path.includes(`/${found.id}/`))
      const index = Number(body.get('part'))
      const file = body.get('file')
      await refuse(index, options)
      if (!upload || index !== upload.parts.length)
        throw new ApiError(409, 'out of order', 'CONFLICT', false, undefined, undefined, { reason: 'order' })
      accept(upload, file instanceof File ? file.size : 0)
      return view(upload)
    }
  })

  afterEach(() => {
    transport.send = () => Promise.resolve({})
  })

  const site = (fill = 0) => new File([new Uint8Array(9 * MIB).fill(fill)], 'site.zip')
  const everyPartOnce = [4 * MIB, 4 * MIB, MIB]

  async function begin(chosen = site()) {
    const { wrapper, api } = await mountImport()
    api.file.value = chosen
    return { wrapper, api, done: api.upload() }
  }

  async function stopAtSecondPart(chosen = site()) {
    refuse = (index) => (index === 1 ? Promise.reject(busy()) : Promise.resolve())
    const begun = await begin(chosen)
    await begun.done
    refuse = () => Promise.resolve()
    return begun
  }

  it('shows the repeat of a part with the bytes before it, and stores each part once', async () => {
    let goOn: () => void = () => undefined
    refuse = (index, options) => {
      if (index !== 1) return Promise.resolve()
      options.onProgress?.({ loaded: 4 * MIB, total: 4 * MIB, percent: 100 })
      options.onBusy?.({ attempt: 1, attempts: 5, waiting: true })
      return new Promise((resolve) => {
        goOn = resolve
      })
    }
    const { wrapper, api, done } = await begin()
    await vi.waitFor(() => expect(api.repeat.value).toEqual({ attempt: 1, attempts: 5, waiting: true }))
    expect(api.sent.value).toBe(4 * MIB)
    expect(api.kept.value).toBeNull()
    goOn()
    await done

    expect(uploads.map((upload) => upload.parts)).toEqual([everyPartOnce])
    expect([api.repeat.value, api.error.value, api.step.value, api.kept.value]).toEqual([null, null, 'staged', null])
    wrapper.unmount()
  })

  it('says that the server was busy once every repeat was refused, and goes on with the next part', async () => {
    const { wrapper, api } = await stopAtSecondPart()
    expect(api.error.value).toMatchObject({
      message: `${en['transfer.error.upload']} ${en['reason.server.body-budget']}`,
      fix: en['upload.busy.fix'],
    })
    expect([api.step.value, api.repeat.value]).toEqual(['choose', null])
    expect(api.kept.value).toMatchObject({ id: 'job-1', size: 9 * MIB })

    await api.upload()
    expect(uploads.map((upload) => upload.parts)).toEqual([everyPartOnce])
    expect(requests).toEqual(['job-1 opened', 'job-1 again'])
    expect([api.step.value, api.error.value]).toEqual(['staged', null])
    wrapper.unmount()
  })

  it('stops an upload that waits, and goes on where it stopped when the file is picked again', async () => {
    refuse = (index, options) =>
      index !== 1
        ? Promise.resolve()
        : new Promise((_resolve, reject) => {
            options.onBusy?.({ attempt: 1, attempts: 5, waiting: true })
            options.signal?.addEventListener('abort', () => reject(new ApiError(0, 'Upload aborted', 'ABORTED', false)))
          })
    const { wrapper, api, done } = await begin()
    await vi.waitFor(() => expect(api.repeat.value).not.toBeNull())
    api.stopUpload()
    await done
    expect([api.step.value, api.stopped.value, api.repeat.value, api.error.value, api.file.value?.name]).toEqual([
      'choose',
      true,
      null,
      null,
      'site.zip',
    ])
    expect(api.kept.value?.id).toBe('job-1')

    refuse = () => Promise.resolve()
    api.file.value = site()
    await api.upload()
    expect(uploads.map((upload) => upload.parts)).toEqual([everyPartOnce])
    expect([api.stopped.value, api.step.value]).toEqual([false, 'staged'])
    wrapper.unmount()
  })

  it('goes on after the page was left, and knows there which upload is open', async () => {
    const first = await stopAtSecondPart()
    first.wrapper.unmount()
    useTransferTracker().job.value = null

    const { wrapper, api } = await mountImport()
    await vi.waitFor(() => expect(api.kept.value).toMatchObject({ id: 'job-1', size: 9 * MIB }))
    api.file.value = site()
    await api.upload()
    expect(uploads.map((upload) => upload.parts)).toEqual([everyPartOnce])
    expect(api.step.value).toBe('staged')
    wrapper.unmount()
  })

  it('goes on behind a part the server stored although its answer was lost', async () => {
    transport.send = (path, body, options) => {
      const upload = uploads[0]!
      if (upload.parts.length === 1 && options) {
        accept(upload, 4 * MIB)
        return Promise.reject(new ApiError(0, 'Network error', 'NETWORK', false))
      }
      const file = body.get('file')
      accept(upload, file instanceof File ? file.size : 0)
      return Promise.resolve(view(upload))
    }
    const { wrapper, api, done } = await begin()
    await done
    expect(api.error.value).not.toBeNull()
    await api.upload()
    expect(uploads.map((upload) => upload.parts)).toEqual([everyPartOnce])
    expect(api.step.value).toBe('staged')
    wrapper.unmount()
  })

  it('goes on behind the parts another window sent of the same file', async () => {
    let other = true
    refuse = (index) => {
      if (index === 1 && other) {
        other = false
        accept(uploads[0]!, 4 * MIB)
      }
      return Promise.resolve()
    }
    const { wrapper, api, done } = await begin()
    await done
    expect(uploads.map((upload) => upload.parts)).toEqual([everyPartOnce])
    expect([api.error.value, api.step.value]).toEqual([null, 'staged'])
    wrapper.unmount()
  })

  it('stops with the refusal when nothing arrived meanwhile', async () => {
    refuse = (index) =>
      index === 1
        ? Promise.reject(
            new ApiError(409, 'out of order', 'CONFLICT', false, undefined, undefined, { reason: 'order' }),
          )
        : Promise.resolve()
    const { wrapper, api, done } = await begin()
    await done
    expect(plainText(api.error.value ?? '')).toContain(en['reason.transfer.order'])
    expect(uploads[0]?.parts).toEqual([4 * MIB])
    wrapper.unmount()
  })

  it.each([
    ['another size', () => new File(['y'], 'other.zip'), [1]],
    ['the same size', () => site(1), everyPartOnce],
  ])(
    'asks before a file of %s discards what has arrived, and opens the new upload after that',
    async (_what, other, parts) => {
      const { wrapper, api } = await stopAtSecondPart()
      api.file.value = other()
      await api.upload()
      expect(api.replacing.value).toMatchObject({ id: 'job-1', received: 4 * MIB, size: 9 * MIB })
      expect([requests, api.step.value]).toEqual([['job-1 opened'], 'choose'])

      api.keepUpload()
      expect([api.replacing.value, api.kept.value?.id, requests]).toEqual([null, 'job-1', ['job-1 opened']])

      await api.upload()
      await api.replaceUpload()
      expect(requests).toEqual(['job-1 opened', 'job-1 cancelled', 'job-2 opened'])
      expect(uploads[1]?.parts).toEqual(parts)
      expect([api.replacing.value, api.step.value, useTransferTracker().id.value]).toEqual([null, 'staged', 'job-2'])
      wrapper.unmount()
    },
  )

  it('discards an open upload without asking when nothing of it has arrived', async () => {
    refuse = () => Promise.reject(busy())
    const { wrapper, api, done } = await begin()
    await done
    refuse = () => Promise.resolve()
    api.file.value = new File(['y'], 'other.zip')
    await api.upload()
    expect(api.replacing.value).toBeNull()
    expect(requests).toEqual(['job-1 opened', 'job-1 cancelled', 'job-2 opened'])
    wrapper.unmount()
  })

  it.each(['uploading', 'importing'] as const)(
    'never cancels the import another window made of the open upload, seen here as %s',
    async (seen) => {
      const { wrapper, api } = await stopAtSecondPart()
      api.file.value = new File(['y'], 'other.zip')
      if (seen === 'uploading') {
        uploads[0]!.phase = 'importing'
        await api.upload()
      } else {
        await api.upload()
        expect(api.replacing.value?.id).toBe('job-1')
        uploads[0]!.phase = 'importing'
        await api.replaceUpload()
      }
      expect(api.replacing.value).toBeNull()
      expect(requests).toEqual(['job-1 opened', 'job-2 opened'])
      expect(uploads[0]?.phase).toBe('importing')
      expect([api.step.value, useTransferTracker().id.value]).toEqual(['staged', 'job-2'])
      wrapper.unmount()
    },
  )

  it('discards nothing and says so when the state of the open upload cannot be read', async () => {
    const { wrapper, api } = await stopAtSecondPart()
    unregister.push(
      registerEndpoint('/api/admin/transfer/jobs/job-1', {
        method: 'GET',
        handler: (event) => {
          setResponseStatus(event, 500)
          return { error: 'boom', code: 'INTERNAL', runId: 'r1' }
        },
      }),
    )
    api.file.value = new File(['y'], 'other.zip')
    await api.upload()
    expect(plainText(api.error.value ?? '')).toContain(en['transfer.error.upload'].replace(/\.$/, ''))
    expect([requests, api.comparing.value, api.uploading.value]).toEqual([['job-1 opened'], false, false])
    wrapper.unmount()
  })

  it('knows after the page was left which file the open upload is of, and forgets it once the file is staged', async () => {
    const first = await stopAtSecondPart()
    first.wrapper.unmount()
    useTransferTracker().job.value = null

    const { wrapper, api } = await mountImport()
    await vi.waitFor(() => expect(api.kept.value?.id).toBe('job-1'))
    expect(api.keptName.value).toBe('site.zip')
    api.file.value = site(1)
    await api.upload()
    expect(api.replacing.value?.id).toBe('job-1')
    api.keepUpload()

    api.file.value = site()
    await api.upload()
    expect(api.step.value).toBe('staged')
    expect(useTransferTracker().file.value).toBeNull()
    wrapper.unmount()
  })

  it('asks also before the page has read the open upload after a reload', async () => {
    const first = await stopAtSecondPart()
    first.wrapper.unmount()
    useTransferTracker().job.value = null

    const { wrapper, api } = await mountImport()
    expect(useTransferTracker().job.value).toBeNull()
    api.file.value = new File(['y'], 'other.zip')
    await api.upload()
    expect([api.replacing.value?.id, requests]).toEqual(['job-1', ['job-1 opened']])
    wrapper.unmount()
  })

  it('leaves an open upload alone when nothing tells whether the chosen file is another one', async () => {
    const { wrapper, api } = await stopAtSecondPart()
    useTransferTracker().track('job-1')
    api.file.value = site(1)
    await api.upload()
    expect(requests).toEqual(['job-1 opened', 'job-2 opened'])
    expect(uploads[0]?.phase).toBe('uploading')
    wrapper.unmount()
  })

  it('forgets an upload the server removed meanwhile', async () => {
    const { wrapper, api } = await stopAtSecondPart()
    refuse = () => {
      uploads = []
      return Promise.reject(new ApiError(404, 'gone', 'NOT_FOUND', false))
    }
    await api.upload()
    expect(api.error.value).not.toBeNull()
    expect([api.kept.value, useTransferTracker().id.value]).toEqual([null, null])
    wrapper.unmount()
  })

  it('names the open uploads when there are too many, and uploads once one of them is discarded', async () => {
    uploads = ['a', 'b'].map((sha256, n) => ({
      id: `job-${n + 1}`,
      size: 100,
      sha256,
      parts: [40],
      phase: 'uploading',
    }))
    const { wrapper, api, done } = await begin()
    await done
    expect(api.error.value).toEqual({
      message: `${en['transfer.error.upload']} ${en['reason.transfer.too-many-uploads']}`,
      fix: en['reason.transfer.too-many-uploads.fix'],
    })
    expect(api.openUploads.value).toEqual(
      [1, 2].map((n) => ({ id: `job-${n}`, size: 100, received: 40, createdAt: 1, expiresAt: 2 })),
    )

    expect(api.limited.value).toBe(true)

    await expect(api.discard('job-2')).resolves.toBe('discarded')
    expect([api.openUploads.value.map((upload) => upload.id), api.error.value, api.limited.value]).toEqual([
      ['job-1'],
      null,
      false,
    ])
    await api.upload()
    expect(api.openUploads.value).toEqual([])
    expect(requests).toEqual(['job-2 cancelled', 'job-3 opened'])
    expect(api.step.value).toBe('staged')
    wrapper.unmount()
  })

  it('counts an upload the server no longer has as discarded, and keeps the list when discarding fails', async () => {
    uploads = ['a', 'b'].map((sha256, n) => ({
      id: `job-${n + 1}`,
      size: 100,
      sha256,
      parts: [40],
      phase: 'uploading',
    }))
    const { wrapper, api, done } = await begin()
    await done
    unregister.push(
      registerEndpoint('/api/admin/transfer/jobs/job-1/cancel', {
        method: 'POST',
        handler: (event) => {
          setResponseStatus(event, 500)
          return { error: 'boom', code: 'INTERNAL', runId: 'r1' }
        },
      }),
    )
    await expect(api.discard('job-1')).resolves.toBeNull()
    expect(plainText(api.error.value ?? '')).toContain(en['transfer.error.discard'].replace(/\.$/, ''))
    expect([api.openUploads.value.length, api.limited.value]).toEqual([2, false])

    uploads = uploads.slice(0, 1)
    await expect(api.discard('job-2')).resolves.toBe('discarded')
    expect([api.openUploads.value.map((upload) => upload.id), api.error.value]).toEqual([['job-1'], null])
    wrapper.unmount()
  })

  it.each(['before it is read', 'after it was read'])(
    'takes an upload off the list, and does not cancel it, when another window completed it %s',
    async (when) => {
      uploads = ['a', 'b'].map((sha256, n) => ({
        id: `job-${n + 1}`,
        size: 100,
        sha256,
        parts: [40],
        phase: 'uploading',
      }))
      const { wrapper, api, done } = await begin()
      await done
      if (when === 'before it is read') uploads[0]!.phase = 'checking'
      else {
        unregister.push(
          registerEndpoint('/api/admin/transfer/jobs/job-1/cancel', {
            method: 'POST',
            handler: (event) => {
              setResponseStatus(event, 409)
              return { error: 'staging', code: 'CONFLICT', runId: 'r1', details: { reason: 'phase', phase: 'staging' } }
            },
          }),
        )
      }
      await expect(api.discard('job-1')).resolves.toBe('completed')
      expect(requests).toEqual([])
      expect([api.openUploads.value.map((upload) => upload.id), api.error.value]).toEqual([['job-2'], null])
      wrapper.unmount()
    },
  )
})

describe('useTransferImport late report', () => {
  const problem: TransferReportItem = {
    entry: 1,
    area: 'content',
    collection: 'pages',
    locale: 'en',
    label: 'Old page',
    check: 'invalid',
    outcome: null,
    reason: null,
    failure: null,
    notes: [],
    problems: {},
    attempts: 0,
    passes: ['check'],
    sourceId: null,
    targetId: null,
    overwrite: null,
  }

  it.each([
    ['rows', () => ({ items: [problem], total: 1 })],
    [
      'an error',
      () => {
        throw new Error('unavailable')
      },
    ],
  ])('puts no %s of a discarded import into the next one', async (_what, answer) => {
    const gate = held<null>()
    let asked = 0
    unregister.push(
      registerEndpoint('/api/admin/transfer/jobs/job-1/report', {
        method: 'GET',
        handler: async () => {
          asked += 1
          await gate.answer
          return answer()
        },
      }),
    )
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
  const refuse = (body: Record<string, unknown>) =>
    unregister.push(
      registerEndpoint('/api/admin/transfer/uploads', {
        method: 'POST',
        handler: (event) => {
          setResponseStatus(event, 413)
          return body
        },
      }),
    )

  it('names the limit kestrel names and what to do', async () => {
    refuse({
      error: 'transfer/default: too large',
      code: 'PAYLOAD_TOO_LARGE',
      details: { reason: 'limit', limit: 'maxArchiveBytes' },
    })
    const { wrapper, api } = await mountImport()
    await api.upload()

    expect(api.error.value).toEqual({
      message: `${en['transfer.error.upload']} ${en['transfer.limit.maxArchiveBytes']}`,
      fix: en['transfer.limit.maxArchiveBytes.fix'],
    })
    wrapper.unmount()
  })

  it('keeps what failed and the error id of a server failure with a known cause', async () => {
    unregister.push(
      registerEndpoint('/api/admin/transfer/uploads', {
        method: 'POST',
        handler: (event) => {
          setResponseStatus(event, 500)
          return { error: 'disk full', code: 'INTERNAL', retryable: false, details: { reason: 'storage-full' } }
        },
      }),
    )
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

describe('useTransferImport whose prepared files are gone', () => {
  const failure = { reason: 'file-missing', message: 'the staged files are missing' }
  const refuse = (step: 'check' | 'confirm') =>
    unregister.push(
      registerEndpoint(`/api/admin/transfer/jobs/job-1/${step}`, {
        method: 'POST',
        handler: (event) => {
          setResponseStatus(event, 409)
          return {
            error: 'transfer/default: the staged files are missing',
            code: 'CONFLICT',
            retryable: false,
            details: { reason: 'file-missing' },
          }
        },
      }),
    )
  const answerRead = (answer: (event: H3Event) => unknown) =>
    unregister.push(registerEndpoint('/api/admin/transfer/jobs/job-1', { method: 'GET', handler: answer }))
  const steps = {
    check: { phase: 'staged', act: (api: ReturnType<typeof useTransferImport>) => api.check('migration', false) },
    confirm: {
      phase: 'checked',
      act: (api: ReturnType<typeof useTransferImport>) =>
        api.confirm({ conflictMode: 'skip', includeBroken: false, removeHiddenBlocks: false, removeUndeclared: false }),
    },
  } as const

  async function mountedIn(phase: TransferJob['phase']) {
    unregister.push(
      registerEndpoint('/api/admin/transfer/jobs/job-1/report', {
        method: 'GET',
        handler: () => ({ items: [], total: 0 }),
      }),
    )
    useTransferTracker().track('job-1')
    useTransferTracker().job.value = job({ phase })
    return mountImport()
  }

  it.each(['check', 'confirm'] as const)(
    'shows the import as failed at once when the %s finds it, and says the cause once',
    async (step) => {
      refuse(step)
      answerRead(() => job({ phase: 'failed', failure }))
      const { wrapper, api } = await mountedIn(steps[step].phase)

      await steps[step].act(api)

      expect(api.step.value).toBe('failed')
      expect(api.refusal.value).toEqual({
        message: en['transfer.refused.file-missing'],
        technical: [],
        fix: en['transfer.refused.file-missing.fix'],
      })
      expect(api.error.value).toBeNull()
      wrapper.unmount()
    },
  )

  it.each(['check', 'confirm'] as const)(
    'shows the import as failed after the refused %s also when it cannot be read again',
    async (step) => {
      refuse(step)
      answerRead((event) => {
        setResponseStatus(event, 503)
        return { error: 'down', code: 'TRANSIENT', retryable: true }
      })
      const { wrapper, api } = await mountedIn(steps[step].phase)

      await steps[step].act(api)

      expect(api.step.value).toBe('failed')
      expect(api.refusal.value).toEqual({
        message: en['transfer.refused.file-missing'],
        technical: [],
        fix: en['transfer.refused.file-missing.fix'],
      })
      expect(api.error.value).toBeNull()
      wrapper.unmount()
    },
  )

  it('shows the running import and no failure when another window started it before the refusal', async () => {
    refuse('confirm')
    answerRead(() => job({ phase: 'importing' }))
    const { wrapper, api } = await mountedIn('checked')

    await steps.confirm.act(api)

    expect(api.step.value).toBe('importing')
    expect(api.refusal.value).toBeNull()
    expect(api.error.value).toBe(en['transfer.error.phase'])
    expect(api.stale.value).toBe(true)
    wrapper.unmount()
  })
})

describe('useTransferImport that cannot read the state of a running import', () => {
  afterEach(() => vi.useRealTimers())

  it('asks less and less often, says so, and returns to the usual pace after an answer', async () => {
    let reads = 0
    let down = true
    unregister.push(
      registerEndpoint('/api/admin/transfer/jobs/job-1', {
        method: 'GET',
        handler: (event) => {
          reads += 1
          if (down) {
            setResponseStatus(event, 501)
            return {}
          }
          return job({ phase: 'importing' })
        },
      }),
    )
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
      unregister.push(
        registerEndpoint(`/api/admin/transfer/jobs/${id}`, {
          method: 'GET',
          handler: async (event) => {
            reads += 1
            if (gate) await gate
            if (answer === 'running') return job({ id, phase: 'importing' })
            setResponseStatus(event, answer === 'gone' ? 404 : status)
            return answer === 'gone' ? { code: 'NOT_FOUND', message: 'gone' } : {}
          },
        }),
      )
    }
    unregister.push(
      registerEndpoint('/api/admin/transfer/jobs/job-1/cancel', {
        method: 'POST',
        handler: (event) => {
          setResponseStatus(event, 501)
          return {}
        },
      }),
    )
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

  it('keeps the note while the cause stays and takes the new one when it changes', async () => {
    answer = 'down'
    const { api } = await mounted()
    await next(1500)
    await next(3000)
    await vi.waitFor(() => expect(api.unreachable.value).not.toBeNull())
    const first = api.unreachable.value

    await next(6000)
    expect(api.unreachable.value).toBe(first)

    status = 403
    await next(12_000)
    await vi.waitFor(() => expect(api.unreachable.value).not.toBe(first))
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
