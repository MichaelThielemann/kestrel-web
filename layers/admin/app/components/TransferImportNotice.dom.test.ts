import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AdminSchema } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import { useSchema } from '../composables/useSchema'
import { TRANSFER_IMPORT_KEY, TRANSFER_PHASE_KEY, useTransferTracker } from '../composables/useTransferTracker'
import TransferImportNotice from './TransferImportNotice.vue'

const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: [],
  capabilities: { readTransferJob: { method: 'GET', path: '/admin/transfer/jobs/:id' } },
}

const unregisterAll: (() => void)[] = []

afterEach(() => {
  unregisterAll.splice(0).forEach((unregister) => unregister())
  useTransferTracker().track(null)
  useSchema().clear()
})

describe('TransferImportNotice', () => {
  it('shows a running import from the phase this browser last saw before the server answers, then follows the server', async () => {
    localStorage.setItem(TRANSFER_IMPORT_KEY, 'job-1')
    localStorage.setItem(TRANSFER_PHASE_KEY, 'importing')
    const gate: { open: () => void } = { open: () => undefined }
    const answered = new Promise<void>((resolve) => { gate.open = resolve })
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/transfer/jobs/job-1', {
      method: 'GET',
      handler: async () => {
        await answered
        return { id: 'job-1', kind: 'import', phase: 'finished', progress: { total: 4, settled: 4 } }
      },
    }))
    await useSchema().load()

    const wrapper = await mountSuspended(TransferImportNotice)
    expect(wrapper.text()).toContain(en['transfer.notice.running'])
    gate.open()
    await vi.waitFor(() => expect(wrapper.text()).toBe(''))
    expect(localStorage.getItem(TRANSFER_PHASE_KEY)).toBe('finished')
    wrapper.unmount()
  })
})
