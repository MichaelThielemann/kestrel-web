import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { createError, setResponseStatus } from 'h3'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AdminSchema } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import { useSchema } from '../composables/useSchema'
import { useSystemTabs } from '../composables/useSystemTabs'
import { useTransferTracker } from '../composables/useTransferTracker'
import type { TransferJob, TransferReportItem } from '../types/api'
import SystemTransfer from './SystemTransfer.vue'
import TransferImportConfirm from './TransferImportConfirm.vue'

const routes = {
  startTransferExport: { method: 'POST', path: '/admin/transfer/exports' },
  readTransferExport: { method: 'GET', path: '/admin/transfer/exports/:id' },
  createTransferUpload: { method: 'POST', path: '/admin/transfer/uploads' },
  readTransferJob: { method: 'GET', path: '/admin/transfer/jobs/:id' },
  readTransferReport: { method: 'GET', path: '/admin/transfer/jobs/:id/report' },
  cancelTransferJob: { method: 'POST', path: '/admin/transfer/jobs/:id/cancel' },
  confirmTransferJob: { method: 'POST', path: '/admin/transfer/jobs/:id/confirm' },
} as const

function schema(names: (keyof typeof routes)[]): AdminSchema {
  return {
    locales: { all: ['en'], primary: 'en', prefixPrimary: false },
    collections: [],
    features: [],
    capabilities: Object.fromEntries(names.map((name) => [name, routes[name]])),
  }
}

function job(changes: Partial<TransferJob>): TransferJob {
  return {
    id: 'job-1', kind: 'import', phase: 'checked', size: 2048, received: 2048, parts: 1, failure: null, createdAt: 1, expiresAt: 2, manifest: null, notChecked: [],
    counts: { content: { pages: 3 }, media: 0, framing: 0, users: 0 }, mode: 'migration', conflictMode: null, includeBroken: false,
    removeHiddenBlocks: false, omitHiddenBlocks: false, hiddenBlocks: null, wave: null,
    summary: { 'content.pages': { new: 1, changed: 2 } }, finishedAt: null,
    ...changes,
  }
}

function item(entry: number, changes: Partial<TransferReportItem>): TransferReportItem {
  return { entry, area: 'content', collection: 'pages', locale: 'en', label: `Page ${entry}`, check: 'new', outcome: null, reason: null, failure: null, notes: [], problems: {}, attempts: 0, passes: ['check'], sourceId: null, targetId: null, ...changes }
}

const unregisterAll: (() => void)[] = []

afterEach(() => {
  unregisterAll.splice(0).forEach((unregister) => unregister())
  useTransferTracker().track(null)
  useSchema().clear()
})

describe('SystemTransfer', () => {
  it('names the missing right on the half the account may not use and leaves the other half usable', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema(['startTransferExport', 'readTransferExport']) }))
    await useSchema().load()

    const wrapper = await mountSuspended(SystemTransfer)
    expect(wrapper.text()).toContain(en['transfer.import.denied'])
    expect(wrapper.text()).not.toContain(en['transfer.export.denied'])
    expect(wrapper.text()).toContain(en['transfer.export.start'])
    wrapper.unmount()
  })

  it('picks up a checked import this browser follows and shows the result of the check', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema(['createTransferUpload', 'readTransferJob', 'readTransferReport', 'cancelTransferJob']) }))
    unregisterAll.push(registerEndpoint('/api/admin/transfer/jobs/job-1', { method: 'GET', handler: () => job({}) }))
    unregisterAll.push(registerEndpoint('/api/admin/transfer/jobs/job-1/report', {
      method: 'GET',
      handler: () => ({ items: [item(1, {}), item(2, { check: 'changed' }), item(3, { check: 'invalid', reason: 'missing-target' })], total: 3 }),
    }))
    await useSchema().load()
    useTransferTracker().track('job-1')

    const wrapper = await mountSuspended(SystemTransfer)
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['transfer.checked.lead.migration']))
    expect(wrapper.findAll('tbody tr').map((row) => row.findAll('td').map((cell) => cell.text()))).toEqual([['1', '0', '2', '0', '0']])
    expect(wrapper.text()).toContain(en['transfer.export.denied'])
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['transfer.reason.missing-target']))
    expect(wrapper.text()).toContain('Page 3 (EN)')
    expect(wrapper.text()).not.toContain('Page 2 (EN)')
    wrapper.unmount()
  })
})

describe('SystemTransfer import outcomes', () => {
  const importRoutes: (keyof typeof routes)[] = ['createTransferUpload', 'readTransferJob', 'readTransferReport', 'cancelTransferJob']

  async function follow(current: TransferJob, report: () => unknown = () => ({ items: [], total: 0 })) {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema(importRoutes) }))
    unregisterAll.push(registerEndpoint('/api/admin/transfer/jobs/job-1', { method: 'GET', handler: () => current }))
    unregisterAll.push(registerEndpoint('/api/admin/transfer/jobs/job-1/report', { method: 'GET', handler: report }))
    await useSchema().load()
    useTransferTracker().track('job-1')
    return mountSuspended(SystemTransfer)
  }

  it('offers to discard a check that wrote nothing instead of cancelling an import', async () => {
    const wrapper = await follow(job({}))
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['transfer.cancel.discard.open']))
    expect(wrapper.text()).not.toContain(en['transfer.cancel.open'])
    wrapper.unmount()
  })

  it('says that a discarded check wrote nothing', async () => {
    const wrapper = await follow(job({ phase: 'cancelled' }))
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['transfer.report.discarded']))
    expect(wrapper.text()).toContain(en['transfer.report.nothingWritten'])
    expect(wrapper.find('table').exists()).toBe(false)
    wrapper.unmount()
  })

  it('shows a file the server refused for its content as a warning and a failure of the server as an error', async () => {
    const refused = await follow(job({ phase: 'failed', failure: { reason: 'checksum', message: 'sha256 mismatch' } }))
    await vi.waitFor(() => expect(refused.text()).toContain(en['transfer.import.failed']))
    expect(refused.find('.transfer .ui-alert--warning').exists()).toBe(true)
    expect(refused.text()).not.toContain('sha256 mismatch')
    expect(refused.text()).not.toContain('job-1')
    refused.unmount()
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useTransferTracker().track(null)
    useSchema().clear()

    const broken = await follow(job({ phase: 'failed', failure: { reason: 'read', message: 'disk full' } }))
    await vi.waitFor(() => expect(broken.text()).toContain(en['transfer.import.failed']))
    expect(broken.find('.transfer .ui-alert--error').exists()).toBe(true)
    expect(broken.text()).toContain('job-1')
    expect(broken.text()).not.toContain('disk full')
    broken.unmount()
  })

  it('reports a report download that failed instead of doing nothing', async () => {
    let calls = 0
    const wrapper = await follow(job({ phase: 'finished', conflictMode: 'skip', summary: { 'content.pages': { created: 1 } } }), () => {
      calls += 1
      if (calls > 1) throw createError({ statusCode: 500, statusMessage: 'unavailable' })
      return { items: [item(1, { outcome: 'created' })], total: 1 }
    })
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['transfer.report.download']))
    const download = wrapper.findAll('button').find((button) => button.text() === en['transfer.report.download'])
    await download?.trigger('click')
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['transfer.error.reportFile']))
    expect(wrapper.find('.transfer .ui-alert--error').exists()).toBe(true)
    wrapper.unmount()
  })
})

describe('SystemTransfer confirm', () => {
  it('explains a start the server refused because the import moved on, without the server text', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema(['createTransferUpload', 'readTransferJob', 'readTransferReport', 'cancelTransferJob', 'confirmTransferJob']) }))
    unregisterAll.push(registerEndpoint('/api/admin/transfer/jobs/job-1', { method: 'GET', handler: () => job({}) }))
    unregisterAll.push(registerEndpoint('/api/admin/transfer/jobs/job-1/report', { method: 'GET', handler: () => ({ items: [item(1, {})], total: 1 }) }))
    unregisterAll.push(registerEndpoint('/api/admin/transfer/jobs/job-1/confirm', {
      method: 'POST',
      handler: (event) => {
        setResponseStatus(event, 409)
        return { error: 'job is not checked', code: 'CONFLICT', retryable: false }
      },
    }))
    await useSchema().load()
    useTransferTracker().track('job-1')

    const wrapper = await mountSuspended(SystemTransfer, { attachTo: document.body })
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['transfer.checked.import']))
    await wrapper.findAll('button').find((button) => button.text() === en['transfer.checked.import'])?.trigger('click')
    const start = () => [...document.body.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find((button) => button.textContent?.trim() === en['transfer.confirm.start'])
    await vi.waitFor(() => expect(start()).toBeDefined())
    start()?.click()
    await vi.waitFor(() => expect(document.body.querySelector('[role="dialog"]')?.textContent).toContain(en['transfer.error.phase']))
    expect(document.body.querySelector('[role="dialog"]')?.textContent).not.toContain('job is not checked')
    expect(document.body.querySelector('[role="dialog"] .ui-alert--warning')).not.toBeNull()
    expect(start()).toBeUndefined()
    wrapper.unmount()
  })
})

describe('System tab for import and export', () => {
  it('appears after the users tab for an account with either transfer right and stays hidden without both', async () => {
    for (const [names, shown] of [[['createTransferUpload'], true], [['startTransferExport'], true], [[], false]] as const) {
      const unregister = registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => ({ ...schema([...names]), capabilities: { ...schema([...names]).capabilities, listUsers: { method: 'GET', path: '/admin/users' } } }) })
      await useSchema().load()
      const tabs = useSystemTabs().visibleTabs.value
      expect(tabs.includes('transfer')).toBe(shown)
      if (shown) expect(tabs.indexOf('transfer')).toBe(tabs.indexOf('users') + 1)
      unregister()
      useSchema().clear()
    }
  })
})

describe('TransferImportConfirm', () => {
  const base = { open: true, mode: 'import' as const, broken: 0, hiddenBlocks: 0, revisions: false, busy: false, error: null, areaOf: () => 'Pages' }

  it('names every entry an overwrite replaces and starts only after the editor ticks that it understood', async () => {
    const replacements = [item(2, { check: 'changed' }), item(5, { check: 'conflict', reason: 'conflict' })]
    const wrapper = await mountSuspended(TransferImportConfirm, {
      props: { ...base, choice: { conflictMode: 'overwrite', includeBroken: false, removeHiddenBlocks: false }, replaced: 2, replacements },
      attachTo: document.body,
    })
    const dialog = () => document.body.querySelector('[role="dialog"]')
    await vi.waitFor(() => expect(dialog()).not.toBeNull())
    const text = dialog()?.textContent ?? ''
    expect(text).toContain('2 existing entries will be replaced.')
    expect(text).toContain(en['transfer.confirm.replacedLost'])
    expect(text).toContain('Page 2 (EN)')
    expect(text).toContain('Page 5 (EN)')
    const start = [...document.body.querySelectorAll<HTMLButtonElement>('button')].find((button) => button.textContent?.trim() === en['transfer.confirm.start'])
    expect(start?.disabled).toBe(true)
    document.body.querySelector<HTMLInputElement>('.transfer-confirm__tick input')?.click()
    await vi.waitFor(() => expect(start?.disabled).toBe(false))
    wrapper.unmount()
  })

  it('asks for no tick and names nothing when the import leaves existing entries as they are', async () => {
    const wrapper = await mountSuspended(TransferImportConfirm, {
      props: { ...base, choice: { conflictMode: 'skip', includeBroken: false, removeHiddenBlocks: false }, replaced: 0, replacements: [] },
      attachTo: document.body,
    })
    await vi.waitFor(() => expect(document.body.querySelector('[role="dialog"]')).not.toBeNull())
    expect(document.body.querySelector('.transfer-confirm__tick')).toBeNull()
    expect(document.body.querySelector('.transfer-confirm__list')).toBeNull()
    wrapper.unmount()
  })
})
