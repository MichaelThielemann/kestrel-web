import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { setResponseStatus } from 'h3'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema, TransferExportJob } from '#kestrel-admin/types/api'
import { useSchema } from './useSchema'
import { useTransferExport, type ExportChoice } from './useTransferExport'
import { plainText, technicalOf } from '../utils/display-text'
import { en } from '../i18n/en'

const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: [],
  capabilities: {
    startTransferExport: { method: 'POST', path: '/admin/transfer/exports' },
    readTransferExport: { method: 'GET', path: '/admin/transfer/exports/:id' },
    cancelTransferExport: { method: 'POST', path: '/admin/transfer/exports/:id/cancel' },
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
