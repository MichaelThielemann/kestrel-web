import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { setResponseStatus } from 'h3'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema, TransferExportJob } from '#kestrel-admin/types/api'
import { useSchema } from './useSchema'
import { useTransferExport, type ExportChoice } from './useTransferExport'
import { fixOf, messageOf, plainText, technicalOf } from '../utils/display-text'
import { en } from '../i18n/en'

const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: [],
  capabilities: {
    startTransferExport: { method: 'POST', path: '/admin/transfer/exports' },
    readTransferExport: { method: 'GET', path: '/admin/transfer/exports/:id' },
    cancelTransferExport: { method: 'POST', path: '/admin/transfer/exports/:id/cancel' },
    downloadTransferExport: { method: 'GET', path: '/admin/transfer/exports/:id/download' },
    describeTransferExport: { method: 'POST', path: '/admin/transfer/exports/describe' },
  },
}

const choice: ExportChoice = { content: ['pages'], media: false, users: false, locales: [], omitHiddenBlocks: false }
const job = (id: string, phase: string) => boundaryCast<TransferExportJob>({ id, phase }, 'host')

const unregister: (() => void)[] = []

afterEach(() => {
  unregister.splice(0).forEach((stop) => stop())
  useSchema().clear()
})

describe('useTransferExport', () => {
  it('releases the address of a saved file right after the click, not during it', async () => {
    vi.useFakeTimers()
    onTestFinished(() => {
      vi.useRealTimers()
    })
    let exporter: ReturnType<typeof useTransferExport> | undefined
    const wrapper = await mountSuspended(
      defineComponent({
        setup() {
          exporter = useTransferExport((area) => area)
          return () => h('div')
        },
      }),
    )
    onTestFinished(() => wrapper.unmount())
    const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:saved')
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    onTestFinished(() => {
      create.mockRestore()
      revoke.mockRestore()
      click.mockRestore()
    })

    exporter?.saveBlob(new Blob(['x']), 'export.zip')
    expect(click).toHaveBeenCalledTimes(1)
    expect(revoke).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(0)

    expect(revoke).toHaveBeenCalledWith('blob:saved')
  })
})

describe('useTransferExport late poll', () => {
  it('does not put a cancelled export back after the next one started', async () => {
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    let polls = 0
    let started = 0
    unregister.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregister.push(
      registerEndpoint('/api/admin/transfer/exports', {
        method: 'POST',
        handler: () => job(`export-${++started}`, 'exporting'),
      }),
    )
    unregister.push(
      registerEndpoint('/api/admin/transfer/exports/export-1', {
        method: 'GET',
        handler: async () => {
          polls += 1
          await gate
          return job('export-1', 'exporting')
        },
      }),
    )
    unregister.push(
      registerEndpoint('/api/admin/transfer/exports/export-2', {
        method: 'GET',
        handler: () => job('export-2', 'exporting'),
      }),
    )
    unregister.push(
      registerEndpoint('/api/admin/transfer/exports/export-1/cancel', {
        method: 'POST',
        handler: () => job('export-1', 'cancelled'),
      }),
    )
    await useSchema().load()

    let api: ReturnType<typeof useTransferExport> | undefined
    const wrapper = await mountSuspended(
      defineComponent({
        setup() {
          api = useTransferExport((area) => area)
          return () => h('div')
        },
      }),
    )
    if (!api) throw new Error('expected the composable to run during setup')
    await api.start(choice)
    await vi.waitFor(() => expect(polls).toBe(1), { timeout: 4000 })
    await api.cancel()
    api.reset()
    await api.start(choice)
    release()
    await new Promise((resolve) => setTimeout(resolve, 100))

    expect(api.job.value?.id).toBe('export-2')
    wrapper.unmount()
  }, 10000)
})

describe('useTransferExport refused start', () => {
  async function refusedWith(reason: string, status = 409) {
    unregister.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregister.push(
      registerEndpoint('/api/admin/transfer/exports', {
        method: 'POST',
        handler: (event) => {
          setResponseStatus(event, status)
          return { error: 'transfer/default: refused', code: 'CONFLICT', retryable: false, details: { reason } }
        },
      }),
    )
    await useSchema().load()
    let api: ReturnType<typeof useTransferExport> | undefined
    const wrapper = await mountSuspended(
      defineComponent({
        setup() {
          api = useTransferExport((area) => area)
          return () => h('div')
        },
      }),
    )
    onTestFinished(() => wrapper.unmount())
    await api!.start(choice)
    return [plainText(api!.error.value ?? ''), ...technicalOf(api!.error.value ?? '').map((part) => part.errorId)].join(
      ' ',
    )
  }

  it.each(['export-running', 'omit-hidden-blocks'] as const)('says cause and fix of %s', async (reason) => {
    const said = await refusedWith(reason)

    expect(said).toContain(en[`reason.transfer.${reason}`])
    expect(said).toContain(en[`reason.transfer.${reason}.fix`])
    expect(said).toContain(`${en['transfer.error.exportStart']} `)
  })

  it('adds the error id to a server failure with a known cause', async () => {
    const said = await refusedWith('storage-full', 500)

    expect(said).toContain(`${en['transfer.error.exportStart']} `)
    expect(said).toContain(en['error.idSegment'].replace('{id}', ''))
  })
})

describe('useTransferExport progress after a failed request', () => {
  const wait = { timeout: 8000 }
  const states: Record<number, [number, string]> = {
    401: [401, 'UNAUTHENTICATED'],
    404: [404, 'NOT_FOUND'],
    403: [403, 'FORBIDDEN'],
    500: [500, 'INTERNAL'],
  }

  async function running(reads: (number | string)[], cancelStatus?: number) {
    let read = 0
    unregister.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregister.push(
      registerEndpoint('/api/admin/transfer/exports', { method: 'POST', handler: () => job('export-1', 'exporting') }),
    )
    unregister.push(
      registerEndpoint('/api/admin/transfer/exports/export-1', {
        method: 'GET',
        handler: (event) => {
          const answer = reads[Math.min(read++, reads.length - 1)]!
          if (answer === 'never') return new Promise(() => {})
          if (typeof answer === 'string') return job('export-1', answer)
          const [status, code] = states[answer]!
          setResponseStatus(event, status)
          return { error: 'x', code }
        },
      }),
    )
    unregister.push(
      registerEndpoint('/api/admin/transfer/exports/export-1/cancel', {
        method: 'POST',
        handler: (event) => {
          setResponseStatus(event, cancelStatus ?? 500)
          return { error: 'x', code: 'INTERNAL' }
        },
      }),
    )
    await useSchema().load()
    let api: ReturnType<typeof useTransferExport> | undefined
    const wrapper = await mountSuspended(
      defineComponent({
        setup() {
          api = useTransferExport((area) => area)
          return () => h('div')
        },
      }),
    )
    onTestFinished(() => wrapper.unmount())
    await api!.start(choice)
    return { api: api!, reads: () => read }
  }

  it('asks again after one failed read and follows the export to its end', async () => {
    const { api } = await running([500, 'finished'])

    await vi.waitFor(() => expect(api.job.value?.phase).toBe('finished'), wait)
    expect(api.unreachable.value).toBeNull()
  }, 12_000)

  it('says after repeated failures that it keeps asking, and takes that back with the next answer', async () => {
    const { api } = await running([500, 500, 'exporting'])

    await vi.waitFor(() => expect(api.unreachable.value).not.toBeNull(), wait)
    expect(plainText(api.unreachable.value!)).toContain(en['transfer.error.exportState'])
    expect(plainText(api.unreachable.value!)).toContain(en['transfer.error.retrying'])
    await vi.waitFor(() => expect(api.unreachable.value).toBeNull(), wait)
  }, 20_000)

  it('stops asking about an export the account may not read and says so', async () => {
    const { api, reads } = await running([403])

    await vi.waitFor(() => expect(api.unreachable.value).not.toBeNull(), wait)
    expect(plainText(api.unreachable.value!)).not.toContain(en['transfer.error.retrying'])
    await new Promise((resolve) => setTimeout(resolve, 3500))
    expect(reads()).toBe(1)
  }, 12_000)

  it('goes back to the choice when the export is gone from the server', async () => {
    const { api } = await running([404])

    await vi.waitFor(() => expect(api.job.value).toBeNull(), wait)
    expect(plainText(api.error.value!)).toContain(en['transfer.export.gone'])
  }, 12_000)

  it('keeps following the export when cancelling it failed', async () => {
    const { api } = await running(['finished'])

    await api.cancel()

    expect(plainText(api.error.value!)).toContain(en['transfer.error.cancel'])
    await vi.waitFor(() => expect(api.job.value?.phase).toBe('finished'), wait)
    expect(api.error.value).toBeNull()
  }, 12_000)

  it('takes the note about a failed cancel back once the export turns out cancelled', async () => {
    const { api } = await running(['cancelled'])

    await api.cancel()

    await vi.waitFor(() => expect(api.job.value?.phase).toBe('cancelled'), wait)
    expect(api.error.value).toBeNull()
  }, 12_000)

  it('keeps the note it shows while further reads fail for the same cause', async () => {
    const { api, reads } = await running([500])

    await vi.waitFor(() => expect(api.unreachable.value).not.toBeNull(), wait)
    const shown = api.unreachable.value
    await api.readNow()

    expect(reads()).toBe(3)
    expect(api.unreachable.value).toBe(shown)
  }, 12_000)

  it('says of an expired session what to do beside asking again', async () => {
    const { api } = await running([401])

    await vi.waitFor(() => expect(api.unreachable.value).not.toBeNull(), wait)
    expect(messageOf(api.unreachable.value!)).toBe(`${en['error.sessionExpired']} ${en['transfer.error.retrying']}`)
    expect(fixOf(api.unreachable.value!)).toBe(en['transfer.error.signedOut.fix'])
  }, 12_000)

  it('says of a session that expired before the question about hidden blocks what to do', async () => {
    unregister.push(
      registerEndpoint('/api/admin/transfer/exports/describe', {
        method: 'POST',
        handler: (event) => {
          setResponseStatus(event, 401)
          return { error: 'x', code: 'UNAUTHENTICATED' }
        },
      }),
    )
    const { api } = await running(['finished'])

    api.describe(choice)
    await api.settled()

    await vi.waitFor(() => expect(api.unanswered.value).not.toBeNull(), wait)
    expect(messageOf(api.unanswered.value!)).toBe(
      `${en['error.sessionExpired']} ${en['transfer.error.describe.start']}`,
    )
    expect(fixOf(api.unanswered.value!)).toBe(en['transfer.error.signedOut.fix'])
  }, 12_000)

  it('gives a read that never answers up, says so and asks again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    onTestFinished(() => {
      vi.useRealTimers()
    })
    const { api, reads } = await running(['never', 'never', 'finished'])

    await vi.advanceTimersByTimeAsync(40_000)
    await vi.advanceTimersByTimeAsync(40_000)
    expect(plainText(api.unreachable.value!)).toContain(en['transfer.error.exportState'])
    await vi.advanceTimersByTimeAsync(40_000)

    await vi.waitFor(() => expect(api.job.value?.phase).toBe('finished'), wait)
    expect(reads()).toBe(3)
  }, 12_000)
})

describe('useTransferExport late answer of an older export', () => {
  async function overtaken(second: 'finished' | 'forbidden' | 'pending') {
    let release: (status: number) => void = () => {}
    const gate = new Promise<number>((resolve) => {
      release = resolve
    })
    const reads: Record<string, number> = { 'export-1': 0, 'export-2': 0 }
    let started = 0
    unregister.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregister.push(
      registerEndpoint('/api/admin/transfer/exports', {
        method: 'POST',
        handler: () => job(`export-${++started}`, 'exporting'),
      }),
    )
    unregister.push(
      registerEndpoint('/api/admin/transfer/exports/export-1', {
        method: 'GET',
        handler: async (event) => {
          reads['export-1']! += 1
          const status = await gate
          setResponseStatus(event, status)
          return status === 200 ? job('export-1', 'exporting') : { error: 'x', code: 'INTERNAL' }
        },
      }),
      registerEndpoint('/api/admin/transfer/exports/export-2', {
        method: 'GET',
        handler: (event) => {
          reads['export-2']! += 1
          if (second === 'pending') return new Promise(() => {})
          if (second === 'finished') return { ...job('export-2', 'finished'), parts: 1 }
          setResponseStatus(event, 403)
          return { error: 'x', code: 'FORBIDDEN' }
        },
      }),
      registerEndpoint('/api/admin/transfer/exports/export-1/cancel', {
        method: 'POST',
        handler: () => job('export-1', 'cancelled'),
      }),
      registerEndpoint('/api/admin/transfer/exports/export-2/download', {
        method: 'GET',
        handler: (event) => {
          setResponseStatus(event, 500)
          return { error: 'x', code: 'INTERNAL' }
        },
      }),
    )
    await useSchema().load()
    let api: ReturnType<typeof useTransferExport> | undefined
    const wrapper = await mountSuspended(
      defineComponent({
        setup() {
          api = useTransferExport((area) => area)
          return () => h('div')
        },
      }),
    )
    onTestFinished(() => wrapper.unmount())
    await api!.start(choice)
    await vi.waitFor(() => expect(reads['export-1']).toBe(1), { timeout: 4000 })
    await api!.cancel()
    api!.reset()
    await api!.start(choice)
    await vi.waitFor(() => expect(reads['export-2']).toBe(1), { timeout: 4000 })
    const answerFirst = async (status: number) => {
      release(status)
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
    return { api: api!, reads, answerFirst }
  }

  it.each([
    ['answers', 200],
    ['fails', 500],
  ])(
    'keeps what the newer export says when the older read %s',
    async (_title, status) => {
      const { api, answerFirst } = await overtaken('finished')
      await vi.waitFor(() => expect(api.job.value?.phase).toBe('finished'))
      await api.download()

      await answerFirst(status)

      expect(plainText(api.error.value!)).toContain(en['transfer.error.download'])
    },
    12_000,
  )

  it('stays refused for the newer export and asks no more about it', async () => {
    const { api, reads, answerFirst } = await overtaken('forbidden')
    await vi.waitFor(() => expect(api.refused.value).toBe(true))

    await answerFirst(200)
    await new Promise((resolve) => setTimeout(resolve, 2000))

    expect(api.refused.value).toBe(true)
    expect(api.unreachable.value).not.toBeNull()
    expect(reads['export-2']).toBe(1)
  }, 12_000)

  it('still counts the read of the newer export as under way', async () => {
    const { api, answerFirst } = await overtaken('pending')

    await answerFirst(200)

    expect(api.reading.value).toBe(true)
  }, 12_000)
})
