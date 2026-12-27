import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import { useSchema } from '../composables/useSchema'
import { TRANSFER_IMPORT_KEY, TRANSFER_PHASE_KEY, useTransferTracker } from '../composables/useTransferTracker'
import { holdAccount } from '../utils/account-state'
import TransferNotice from './TransferNotice.vue'

const routes = {
  readRunningTransferJobs: { method: 'GET', path: '/admin/transfer/jobs/running' },
  readRunningTransferExports: { method: 'GET', path: '/admin/transfer/exports/running' },
} as const

function schema(names: (keyof typeof routes)[]): AdminSchema {
  return {
    locales: { all: ['en'], primary: 'en', prefixPrimary: false },
    collections: [],
    features: [],
    capabilities: Object.fromEntries(names.map((name) => [name, routes[name]])),
  }
}

const running = (phase: string, kind = 'import') => ({ id: `job-${phase}`, kind, phase, createdAt: 1, mine: false })

const unregisterAll: (() => void)[] = []
const polls: number[] = []

beforeEach(() => {
  polls.length = 0
  const real = globalThis.setTimeout
  vi.spyOn(globalThis, 'setTimeout').mockImplementation(
    boundaryCast<typeof setTimeout>((handler: () => void, delay?: number) => {
      if (delay !== 10_000) return real(handler, delay)
      polls.push(delay)
      return 0
    }, 'host'),
  )
})

afterEach(() => {
  vi.restoreAllMocks()
  unregisterAll.splice(0).forEach((unregister) => unregister())
  useTransferTracker().track(null)
  useSchema().clear()
})

describe('TransferNotice', () => {
  it('shows the own import from the phase this browser last saw before the server answers, then the jobs the server lists', async () => {
    holdAccount('u1')
    localStorage.setItem(`${TRANSFER_IMPORT_KEY}:u1`, 'job-1')
    localStorage.setItem(`${TRANSFER_PHASE_KEY}:u1`, 'importing')
    const gate: { open: () => void } = { open: () => undefined }
    const answered = new Promise<void>((resolve) => {
      gate.open = resolve
    })
    unregisterAll.push(
      registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema(['readRunningTransferJobs']) }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/transfer/jobs/running', {
        method: 'GET',
        handler: async () => {
          await answered
          return { items: [], total: 0 }
        },
      }),
    )
    await useSchema().load()

    const wrapper = await mountSuspended(TransferNotice)
    expect(wrapper.text()).toContain(en['transfer.notice.importing'])
    gate.open()
    await vi.waitFor(() => expect(wrapper.text()).toBe(''))
    wrapper.unmount()
  })

  it('says that a checked import waits and an export runs, with the kind and the phase alone', async () => {
    unregisterAll.push(
      registerEndpoint('/api/admin/schema', {
        method: 'GET',
        handler: () => schema(['readRunningTransferJobs', 'readRunningTransferExports']),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/transfer/jobs/running', {
        method: 'GET',
        handler: () => ({ items: [running('checked')], total: 1 }),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/transfer/exports/running', {
        method: 'GET',
        handler: () => ({ items: [running('packing', 'export')], total: 1 }),
      }),
    )
    await useSchema().load()

    const wrapper = await mountSuspended(TransferNotice)
    await vi.waitFor(() => expect(wrapper.text()).toContain('2 transfers are running'))
    expect(wrapper.text()).not.toContain(en['transfer.notice.checked'])
    expect(wrapper.text()).not.toContain(en['transfer.notice.packing'])
    expect(polls).toEqual([10_000])
    wrapper.unmount()
  })

  it('counts several jobs in one line instead of listing them', async () => {
    unregisterAll.push(
      registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema(['readRunningTransferJobs']) }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/transfer/jobs/running', {
        method: 'GET',
        handler: () => ({
          items: ['staged', 'checking', 'importing', 'relinking', 'uploaded'].map((phase) => running(phase)),
          total: 5,
        }),
      }),
    )
    await useSchema().load()

    const wrapper = await mountSuspended(TransferNotice)
    await vi.waitFor(() => expect(wrapper.text()).toContain('5 transfers are running'))
    expect(wrapper.findAll('.transfer-notice__line')).toHaveLength(1)
    expect(wrapper.text()).not.toContain(en['transfer.notice.staged'])
    wrapper.unmount()
  })

  it('stays hidden after the editor dismisses it until the jobs change', async () => {
    const listed = { phase: 'checking' }
    unregisterAll.push(
      registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema(['readRunningTransferJobs']) }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/transfer/jobs/running', {
        method: 'GET',
        handler: () => ({ items: [running(listed.phase)], total: 1 }),
      }),
    )
    await useSchema().load()

    const wrapper = await mountSuspended(TransferNotice)
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['transfer.notice.checking']))
    await wrapper.get(`button[aria-label="${en['transfer.notice.dismiss']}"]`).trigger('click')
    expect(wrapper.find('.transfer-notice').exists()).toBe(false)
    listed.phase = 'importing'
    useTransferTracker().track('job-2')
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['transfer.notice.importing']))
    wrapper.unmount()
  })

  it('asks again as soon as the page changes', async () => {
    let asked = 0
    unregisterAll.push(
      registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema(['readRunningTransferJobs']) }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/transfer/jobs/running', {
        method: 'GET',
        handler: () => {
          asked++
          return { items: [], total: 0 }
        },
      }),
    )
    await useSchema().load()

    const wrapper = await mountSuspended(TransferNotice)
    await vi.waitFor(() => expect(asked).toBe(1))
    await useRouter().push('/after-notice')
    await vi.waitFor(() => expect(asked).toBe(2))
    wrapper.unmount()
  })
})
