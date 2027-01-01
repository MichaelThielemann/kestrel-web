import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { setResponseStatus } from 'h3'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AdminSchema } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import { useSchema } from '../composables/useSchema'
import TransferExport from './TransferExport.vue'

const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: [],
  capabilities: {
    listMedia: { method: 'GET', path: '/media' },
    startTransferExport: { method: 'POST', path: '/admin/transfer/exports' },
    readTransferExport: { method: 'GET', path: '/admin/transfer/exports/:id' },
    cancelTransferExport: { method: 'POST', path: '/admin/transfer/exports/:id/cancel' },
  },
}

const unregister: (() => void)[] = []

afterEach(() => {
  unregister.splice(0).forEach((stop) => stop())
  useSchema().clear()
  document.body.innerHTML = ''
})

describe('export progress while its state cannot be read', () => {
  it('offers to ask at once and takes the note away with the answer', async () => {
    let reachable = false
    const job = { id: 'e1', phase: 'exporting', progress: { settled: 1, total: 4 } }
    unregister.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregister.push(registerEndpoint('/api/admin/transfer/exports', { method: 'POST', handler: () => job }))
    unregister.push(
      registerEndpoint('/api/admin/transfer/exports/e1', {
        method: 'GET',
        handler: (event) => {
          if (reachable) return job
          setResponseStatus(event, 500)
          return { error: 'x', code: 'INTERNAL' }
        },
      }),
    )
    await useSchema().load()
    const wrapper = await mountSuspended(TransferExport, { attachTo: document.body })
    await wrapper
      .findAll('button')
      .find((button) => button.text() === en['transfer.export.start'])!
      .trigger('click')
    const note = () => wrapper.find('[data-test="export-unreachable"]')
    await vi.waitFor(() => expect(note().exists()).toBe(true), { timeout: 8000 })
    expect(note().text()).toContain(en['transfer.error.exportState'])

    reachable = true
    await wrapper.get('[data-test="export-read-retry"]').trigger('click')

    await vi.waitFor(() => expect(note().exists()).toBe(false), { timeout: 1000 })
    expect(wrapper.text()).toContain(en['common.reloaded'])
    wrapper.unmount()
  }, 15_000)
})
