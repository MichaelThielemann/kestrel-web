import { flushPromises } from '@vue/test-utils'
import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { createError, readBody, setResponseStatus } from 'h3'
import { afterEach, describe, expect, it, vi, onTestFinished } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import type { AdminSchema } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import { useSchema } from '../composables/useSchema'
import { useSystemTabs } from '../composables/useSystemTabs'
import { useTransferImport } from '../composables/useTransferImport'
import { useUnsavedInput } from '../composables/useUnsavedInput'
import { useTransferTracker } from '../composables/useTransferTracker'
import type { TransferJob, TransferReportItem } from '../types/api'
import SystemTransfer from './SystemTransfer.vue'
import TransferImportConfirm from './TransferImportConfirm.vue'
import { spyOnTimer } from '../utils/__fixtures__/timers'
import { replyToQuestion } from '../utils/__fixtures__/answer-question'
import { leaveAndStay, tabCloseWarns } from '../utils/__fixtures__/leave-page'
import { mountOnPage } from '../utils/__fixtures__/mount-on-page'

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
    id: 'job-1',
    kind: 'import',
    phase: 'checked',
    size: 2048,
    received: 2048,
    parts: 1,
    failure: null,
    createdAt: 1,
    expiresAt: 2,
    manifest: null,
    notChecked: [],
    counts: { content: { pages: 3 }, media: 0, framing: 0, users: 0 },
    mode: 'migration',
    conflictMode: null,
    includeBroken: false,
    removeHiddenBlocks: false,
    removeUndeclared: false,
    undeclared: null,
    omitHiddenBlocks: false,
    hiddenBlocks: null,
    wave: null,
    step: null,
    summary: { 'content.pages': { new: 1, changed: 2 } },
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

function item(entry: number, changes: Partial<TransferReportItem>): TransferReportItem {
  return {
    entry,
    area: 'content',
    collection: 'pages',
    locale: 'en',
    label: `Page ${entry}`,
    check: 'new',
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
    ...changes,
  }
}

function brokenCounts(skipped: number, skippedOverwrite: number): TransferJob['broken'] {
  const counts = { skipped, skippedOverwrite }
  return { total: counts, areas: skippedOverwrite > 0 ? { 'content.pages': counts } : {} }
}

const unregisterAll: (() => void)[] = []

afterEach(() => {
  unregisterAll.splice(0).forEach((unregister) => unregister())
  useTransferTracker().track(null)
  useSchema().clear()
})

describe('SystemTransfer', () => {
  it('names the missing right on the half the account may not use and leaves the other half usable', async () => {
    unregisterAll.push(
      registerEndpoint('/api/admin/schema', {
        method: 'GET',
        handler: () => schema(['startTransferExport', 'readTransferExport']),
      }),
    )
    await useSchema().load()

    const wrapper = await mountSuspended(SystemTransfer)
    expect(wrapper.text()).toContain(en['transfer.import.denied'])
    expect(wrapper.text()).not.toContain(en['transfer.export.denied'])
    expect(wrapper.text()).toContain(en['transfer.export.start'])
    wrapper.unmount()
  })

  it('picks up a checked import this browser follows and shows the result of the check', async () => {
    unregisterAll.push(
      registerEndpoint('/api/admin/schema', {
        method: 'GET',
        handler: () => schema(['createTransferUpload', 'readTransferJob', 'readTransferReport', 'cancelTransferJob']),
      }),
    )
    unregisterAll.push(registerEndpoint('/api/admin/transfer/jobs/job-1', { method: 'GET', handler: () => job({}) }))
    unregisterAll.push(
      registerEndpoint('/api/admin/transfer/jobs/job-1/report', {
        method: 'GET',
        handler: () => ({
          items: [item(1, {}), item(2, { check: 'changed' }), item(3, { check: 'invalid', reason: 'missing-target' })],
          total: 3,
        }),
      }),
    )
    await useSchema().load()
    useTransferTracker().track('job-1')

    const wrapper = await mountSuspended(SystemTransfer)
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['transfer.checked.lead.migration']))
    expect(wrapper.findAll('tbody tr').map((row) => row.findAll('td').map((cell) => cell.text()))).toEqual([
      ['1', '0', '2', '0', '0'],
    ])
    expect(wrapper.text()).toContain(en['transfer.export.denied'])
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['transfer.reason.missing-target']))
    expect(wrapper.text()).toContain('Page 3 (EN)')
    expect(wrapper.text()).not.toContain('Page 2 (EN)')
    wrapper.unmount()
  })
})

describe('SystemTransfer import outcomes', () => {
  const importRoutes: (keyof typeof routes)[] = [
    'createTransferUpload',
    'readTransferJob',
    'readTransferReport',
    'cancelTransferJob',
  ]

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

  it('offers to retry what failed, in the words of the failed entries', async () => {
    const wrapper = await follow(
      job({ phase: 'finished', conflictMode: 'skip', summary: { 'content.pages': { created: 1, failed: 1 } } }),
      () => ({ items: [item(1, { outcome: 'failed' })], total: 1 }),
    )
    await vi.waitFor(() => expect(wrapper.findAll('button').map((button) => button.text())).toContain('Retry failed'))
    wrapper.unmount()
  })

  it('reports a report download that failed instead of doing nothing', async () => {
    let calls = 0
    const wrapper = await follow(
      job({ phase: 'finished', conflictMode: 'skip', summary: { 'content.pages': { created: 1 } } }),
      () => {
        calls += 1
        if (calls > 1) throw createError({ statusCode: 500, statusMessage: 'unavailable' })
        return { items: [item(1, { outcome: 'created' })], total: 1 }
      },
    )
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
    unregisterAll.push(
      registerEndpoint('/api/admin/schema', {
        method: 'GET',
        handler: () =>
          schema([
            'createTransferUpload',
            'readTransferJob',
            'readTransferReport',
            'cancelTransferJob',
            'confirmTransferJob',
          ]),
      }),
    )
    let reads = 0
    unregisterAll.push(
      registerEndpoint('/api/admin/transfer/jobs/job-1', { method: 'GET', handler: () => job({ createdAt: ++reads }) }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/transfer/jobs/job-1/report', {
        method: 'GET',
        handler: () => ({ items: [item(1, {})], total: 1 }),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/transfer/jobs/job-1/confirm', {
        method: 'POST',
        handler: (event) => {
          setResponseStatus(event, 409)
          return { error: 'job is not checked', code: 'CONFLICT', retryable: false }
        },
      }),
    )
    await useSchema().load()
    useTransferTracker().track('job-1')

    const wrapper = await mountSuspended(SystemTransfer, { attachTo: document.body })
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['transfer.checked.import']))
    await wrapper
      .findAll('button')
      .find((button) => button.text() === en['transfer.checked.import'])
      ?.trigger('click')
    const start = () =>
      [...document.body.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(
        (button) => button.textContent?.trim() === en['transfer.confirm.start'],
      )
    await vi.waitFor(() => expect(start()).toBeDefined())
    start()?.click()
    await vi.waitFor(() =>
      expect(document.body.querySelector('[role="dialog"]')?.textContent).toContain(en['transfer.error.phase']),
    )
    expect(document.body.querySelector('[role="dialog"]')?.textContent).not.toContain('job is not checked')
    const footer = document.body.querySelector('[role="dialog"] .ui-dialog__footer')
    expect(footer?.querySelector('.ui-alert--warning')?.textContent).toContain(en['transfer.error.phase'])
    expect(footer?.querySelector('[role="checkbox"]')).toBeNull()
    expect(start()).toBeUndefined()
    await vi.waitFor(() => expect(useTransferTracker().job.value?.createdAt).toBe(2))
    wrapper.unmount()
  })
})

describe('SystemTransfer after the confirmation', () => {
  it('shows the running import the server answers with, without another read', async () => {
    let reads = 0
    unregisterAll.push(
      registerEndpoint('/api/admin/schema', {
        method: 'GET',
        handler: () =>
          schema([
            'createTransferUpload',
            'readTransferJob',
            'readTransferReport',
            'cancelTransferJob',
            'confirmTransferJob',
          ]),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/transfer/jobs/job-1', {
        method: 'GET',
        handler: () => (reads++ === 0 ? job({}) : new Promise<never>(() => {})),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/transfer/jobs/job-1/report', {
        method: 'GET',
        handler: () => ({ items: [item(1, {})], total: 1 }),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/transfer/jobs/job-1/confirm', {
        method: 'POST',
        handler: () =>
          job({
            phase: 'importing',
            conflictMode: 'skip',
            wave: 1,
            step: { current: 2, total: 5 },
            progress: { total: 10, settled: 4 },
          }),
      }),
    )
    await useSchema().load()
    useTransferTracker().track('job-1')

    const wrapper = await mountSuspended(SystemTransfer, { attachTo: document.body })
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['transfer.checked.import']))
    await wrapper
      .findAll('button')
      .find((button) => button.text() === en['transfer.checked.import'])
      ?.trigger('click')
    const start = () =>
      [...document.body.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(
        (button) => button.textContent?.trim() === en['transfer.confirm.start'],
      )
    await vi.waitFor(() => expect(start()).toBeDefined())
    start()?.click()

    await vi.waitFor(() => expect(wrapper.text()).toContain('step 2 of 5'), { timeout: 2000 })
    wrapper.unmount()
  })
})

describe('SystemTransfer late answers', () => {
  const routeNames: (keyof typeof routes)[] = [
    'createTransferUpload',
    'readTransferJob',
    'readTransferReport',
    'cancelTransferJob',
  ]

  function heldAnswer() {
    const gate: { asked: number; answered: number; release: () => void; wait: Promise<void> } = {
      asked: 0,
      answered: 0,
      release: () => {},
      wait: Promise.resolve(),
    }
    gate.wait = new Promise<void>((resolve) => {
      gate.release = resolve
    })
    const handler = (current: TransferJob) => async () => {
      gate.asked += 1
      await gate.wait
      gate.answered += 1
      return current
    }
    return { gate, handler }
  }

  async function answerAfterAnotherImport(
    path: string,
    method: 'GET' | 'POST',
    current: TransferJob,
    act?: () => Promise<void>,
  ) {
    const { gate, handler } = heldAnswer()
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema(routeNames) }))
    if (act) {
      unregisterAll.push(registerEndpoint('/api/admin/transfer/jobs/job-1', { method: 'GET', handler: () => job({}) }))
      unregisterAll.push(
        registerEndpoint('/api/admin/transfer/jobs/job-1/report', {
          method: 'GET',
          handler: () => ({ items: [], total: 0 }),
        }),
      )
    }
    unregisterAll.push(registerEndpoint(path, { method, handler: handler(current) }))
    await useSchema().load()
    useTransferTracker().track('job-1')
    const wrapper = await mountSuspended(SystemTransfer, { attachTo: document.body })
    await act?.()
    await vi.waitFor(() => expect(gate.asked).toBe(1))
    useTransferTracker().track(null)
    useTransferTracker().track('job-2')
    gate.release()
    await vi.waitFor(() => expect(gate.answered).toBe(1))
    await new Promise((resolve) => setTimeout(resolve, 100))
    wrapper.unmount()
  }

  it('does not write a read that answers after another import was started', async () => {
    await answerAfterAnotherImport('/api/admin/transfer/jobs/job-1', 'GET', job({}))
    expect(useTransferTracker().job.value).toBeNull()
  })

  it('does not write the answer of a cancel after another import was started', async () => {
    await answerAfterAnotherImport(
      '/api/admin/transfer/jobs/job-1/cancel',
      'POST',
      job({ phase: 'cancelled' }),
      async () => {
        const button = (scope: string, label: string) =>
          [...document.body.querySelectorAll<HTMLButtonElement>(scope)].find(
            (candidate) => candidate.textContent?.trim() === label,
          )
        const open = () => button('.transfer button', en['transfer.cancel.discard.open'])
        await vi.waitFor(() => expect(open()).toBeDefined())
        open()?.click()
        const confirm = () =>
          button('[role="dialog"] button, [role="alertdialog"] button', en['transfer.cancel.discard.confirm'])
        await vi.waitFor(() => expect(confirm()).toBeDefined())
        confirm()?.click()
      },
    )
    expect(useTransferTracker().job.value).toBeNull()
  })
})

describe('SystemTransfer overwrite and stop', () => {
  const replace: NonNullable<TransferReportItem['overwrite']> = { action: 'replace', reason: null, requires: [] }
  const counts = (neither: number, includeBroken: number) => ({
    neither,
    includeBroken,
    removeHiddenBlocks: neither,
    both: includeBroken,
  })

  async function checked(current: TransferJob, items: TransferReportItem[]) {
    unregisterAll.push(
      registerEndpoint('/api/admin/schema', {
        method: 'GET',
        handler: () =>
          schema([
            'createTransferUpload',
            'readTransferJob',
            'readTransferReport',
            'cancelTransferJob',
            'confirmTransferJob',
          ]),
      }),
    )
    unregisterAll.push(registerEndpoint('/api/admin/transfer/jobs/job-1', { method: 'GET', handler: () => current }))
    unregisterAll.push(
      registerEndpoint('/api/admin/transfer/jobs/job-1/report', {
        method: 'GET',
        handler: () => ({ items, total: items.length }),
      }),
    )
    await useSchema().load()
    useTransferTracker().track('job-1')
    const wrapper = await mountSuspended(SystemTransfer, { attachTo: document.body })
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['transfer.checked.import']))
    return wrapper
  }

  const press = async (target: Element | null, key: string) => {
    target?.dispatchEvent(new KeyboardEvent('keydown', { key, code: key, bubbles: true, cancelable: true }))
    await nextTick()
  }

  const choose = async (wrapper: Awaited<ReturnType<typeof checked>>, mode: 'overwrite' | 'stop') => {
    const label = en[mode === 'stop' ? 'transfer.conflict.stop' : 'transfer.conflict.overwrite']
    await press(wrapper.get('[role="combobox"]').element, 'ArrowDown')
    await vi.waitFor(() => expect(document.activeElement?.textContent?.trim()).toBe(en['transfer.conflict.skip']))
    await press(document.activeElement, mode === 'stop' ? 'End' : 'ArrowDown')
    await vi.waitFor(() => expect(document.activeElement?.textContent?.trim()).toBe(label))
    await press(document.activeElement, 'Enter')
    await vi.waitFor(() =>
      expect(wrapper.text()).toContain(
        en[mode === 'stop' ? 'transfer.conflict.stopHint' : 'transfer.conflict.overwriteHint'],
      ),
    )
  }

  it('counts and lists the entries the check says an overwrite replaces, with the reason the check gave', async () => {
    const items = [
      item(2, { check: 'changed', overwrite: replace }),
      item(3, { check: 'conflict', reason: 'path-duplicate', overwrite: replace }),
      item(4, { check: 'changed', overwrite: { action: 'skip', reason: 'no-route', requires: [] } }),
      item(5, { check: 'changed', overwrite: { action: 'replace', reason: null, requires: ['includeBroken'] } }),
    ]
    const wrapper = await checked(
      job({
        summary: { 'content.pages': { changed: 3, conflict: 1 } },
        overwrite: { total: counts(2, 3), areas: { 'content.pages': counts(2, 3) } },
      }),
      items,
    )
    await choose(wrapper, 'overwrite')
    await vi.waitFor(() => expect(wrapper.text()).toContain('2 existing entries will be replaced.'))
    await wrapper
      .findAll('button')
      .find((button) => button.text() === en['transfer.checked.import'])
      ?.trigger('click')
    const list = () => document.body.querySelector('.transfer-confirm__list')?.textContent ?? ''
    await vi.waitFor(() => expect(list()).toContain('Page 2 (EN)'))
    expect(list()).toContain('Page 3 (EN)')
    expect(list()).not.toContain('Page 4 (EN)')
    expect(list()).not.toContain('Page 5 (EN)')
    expect(list()).toContain(en['transfer.reason.path-duplicate'])
    wrapper.unmount()
  })

  it.each([
    ['skip', 'skip' as const, { offline: 1, skipped: 2 }],
    ['overwrite', 'overwrite' as const, { offline: 3, skipped: 4 }],
  ])(
    'counts in one notice the entries with empty required fields, with the conflict mode %s',
    async (_name, mode, expected) => {
      const found = { skipped: 2, skippedOverwrite: 4, offline: 1, offlineOverwrite: 3 }
      const none = { skipped: 0, skippedOverwrite: 0, offline: 0, offlineOverwrite: 0 }
      const choices = { neither: found, includeBroken: none, removeHiddenBlocks: none, both: none }
      const wrapper = await checked(job({ incomplete: { total: choices, areas: { 'content.pages': choices } } }), [
        item(1, {}),
      ])
      if (mode === 'overwrite') await choose(wrapper, mode)
      await wrapper
        .findAll('button')
        .find((button) => button.text() === en['transfer.checked.import'])
        ?.trigger('click')
      const part = (
        key: 'transfer.confirm.incompleteOfflinePart' | 'transfer.confirm.incompleteSkippedPart',
        n: number,
      ) => en[`${key}_${n === 1 ? 'one' : 'other'}`].replace('{n}', String(n))
      const cause = en['transfer.confirm.incompleteBoth']
        .replace('{total}', String(expected.offline + expected.skipped))
        .replace('{offline}', part('transfer.confirm.incompleteOfflinePart', expected.offline))
        .replace('{skipped}', part('transfer.confirm.incompleteSkippedPart', expected.skipped))
      const dialog = () => document.body.querySelector('[role="dialog"]')?.textContent ?? ''
      await vi.waitFor(() => expect(dialog()).toContain(cause))
      const warned = [...document.body.querySelectorAll('.ui-alert--warning')].map((alert) => alert.textContent ?? '')
      expect(warned.some((text) => text.includes(en['transfer.confirm.migrationStates']))).toBe(true)
      wrapper.unmount()
    },
  )

  it('says once under the report heading how to close the gaps of the listed entries', async () => {
    const gaps = { incomplete: { action: 'offline' as const, total: 1, gaps: [{ paths: ['/title'], total: 1 }] } }
    const items = [item(1, { outcome: 'created', problems: gaps }), item(2, { outcome: 'created', problems: gaps })]
    unregisterAll.push(
      registerEndpoint('/api/admin/schema', {
        method: 'GET',
        handler: () =>
          schema([
            'createTransferUpload',
            'readTransferJob',
            'readTransferReport',
            'cancelTransferJob',
            'confirmTransferJob',
          ]),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/transfer/jobs/job-1', {
        method: 'GET',
        handler: () => job({ phase: 'finished', conflictMode: 'skip' }),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/transfer/jobs/job-1/report', {
        method: 'GET',
        handler: () => ({ items, total: items.length }),
      }),
    )
    await useSchema().load()
    useTransferTracker().track('job-1')
    const wrapper = await mountSuspended(SystemTransfer, { attachTo: document.body })

    await vi.waitFor(() => expect(wrapper.text()).toContain(en['transfer.report.problems']))
    await vi.waitFor(() =>
      expect(wrapper.findAll('.fix-line').map((line) => line.text())).toEqual([
        `${en['fix.label']}: ${en['transfer.report.gapsFix.written']}`,
      ]),
    )
    wrapper.unmount()
  })

  it.each([
    ['skipped', ['skipped'] as const, 'transfer.report.gapsFix.skipped' as const],
    ['written and skipped', ['created', 'skipped'] as const, 'transfer.report.gapsFix.both' as const],
  ])('words the fix of the report for %s entries', async (_name, outcomes, key) => {
    const problems = (action: 'offline' | 'skip') => ({
      incomplete: { action, total: 1, gaps: [{ paths: ['/title'], total: 1 }] },
    })
    const items = outcomes.map((outcome, i) =>
      item(
        i + 1,
        outcome === 'skipped'
          ? { outcome, reason: 'incomplete', problems: problems('skip') }
          : { outcome, problems: problems('offline') },
      ),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/schema', {
        method: 'GET',
        handler: () =>
          schema([
            'createTransferUpload',
            'readTransferJob',
            'readTransferReport',
            'cancelTransferJob',
            'confirmTransferJob',
          ]),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/transfer/jobs/job-1', {
        method: 'GET',
        handler: () => job({ phase: 'finished', conflictMode: 'skip' }),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/transfer/jobs/job-1/report', {
        method: 'GET',
        handler: () => ({ items, total: items.length }),
      }),
    )
    await useSchema().load()
    useTransferTracker().track('job-1')
    const wrapper = await mountSuspended(SystemTransfer, { attachTo: document.body })

    await vi.waitFor(() =>
      expect(wrapper.findAll('.fix-line').map((line) => line.text())).toContain(`${en['fix.label']}: ${en[key]}`),
    )
    wrapper.unmount()
  })

  it('counts the entries with broken links by the chosen conflict mode', async () => {
    const wrapper = await checked(job({ broken: brokenCounts(0, 2) }), [item(1, {})])
    expect(wrapper.text()).not.toContain(en['transfer.checked.includeBroken'])
    await choose(wrapper, 'overwrite')
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['transfer.checked.includeBroken']))
    wrapper.unmount()
  })

  it('blocks a stop only when the server says so and names how many entries block it', async () => {
    const free = await checked(
      job({ summary: { 'content.pages': { new: 1, changed: 2 } }, blocking: 0, stopBlocked: false }),
      [item(1, {})],
    )
    await choose(free, 'stop')
    expect(free.text()).not.toContain('so “Stop the import” does not start')
    free.unmount()
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useTransferTracker().track(null)
    useSchema().clear()

    const stopped = await checked(job({ summary: { 'content.pages': { new: 1 } }, blocking: 3, stopBlocked: true }), [
      item(1, {}),
    ])
    await choose(stopped, 'stop')
    expect(stopped.text()).toContain('The check found 3 changed, colliding or invalid entries')
    expect(
      stopped
        .findAll('button')
        .find((button) => button.text() === en['transfer.checked.import'])
        ?.attributes('disabled'),
    ).toBeDefined()
    stopped.unmount()
  })
})

describe('SystemTransfer running import', () => {
  async function running(current: TransferJob) {
    unregisterAll.push(
      registerEndpoint('/api/admin/schema', {
        method: 'GET',
        handler: () => schema(['createTransferUpload', 'readTransferJob', 'readTransferReport', 'cancelTransferJob']),
      }),
    )
    unregisterAll.push(registerEndpoint('/api/admin/transfer/jobs/job-1', { method: 'GET', handler: () => current }))
    await useSchema().load()
    useTransferTracker().track('job-1')
    return mountSuspended(SystemTransfer)
  }

  it('names the step of the waves the import planned and no counter while it completes links', async () => {
    const delays = spyOnTimer('setTimeout')
    const importing = await running(
      job({
        phase: 'importing',
        conflictMode: 'skip',
        wave: 1,
        step: { current: 2, total: 5 },
        progress: { total: 10, settled: 4 },
      }),
    )
    await vi.waitFor(() => expect(importing.text()).toContain('step 2 of 5'))
    expect(delays()).toContain(1500)
    importing.unmount()
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useTransferTracker().track(null)
    useSchema().clear()

    const relinking = await running(
      job({ phase: 'relinking', conflictMode: 'skip', wave: 4, step: null, progress: { total: 10, settled: 10 } }),
    )
    await vi.waitFor(() => expect(relinking.text()).toContain(en['transfer.relinking.label']))
    expect(relinking.text()).not.toContain('10 of 10')
    expect(relinking.text()).not.toMatch(/step \d+ of/)
    relinking.unmount()
  })
})

describe('SystemTransfer import that is being planned', () => {
  it.each([[{ total: 10, settled: 0 }], [undefined]])(
    'says that it is being prepared and counts nothing, with progress %j',
    async (progress) => {
      const planning = await (async () => {
        unregisterAll.push(
          registerEndpoint('/api/admin/schema', {
            method: 'GET',
            handler: () =>
              schema(['createTransferUpload', 'readTransferJob', 'readTransferReport', 'cancelTransferJob']),
          }),
        )
        unregisterAll.push(
          registerEndpoint('/api/admin/transfer/jobs/job-1', {
            method: 'GET',
            handler: () => job({ phase: 'importing', conflictMode: 'skip', wave: null, step: null, progress }),
          }),
        )
        await useSchema().load()
        useTransferTracker().track('job-1')
        return mountSuspended(SystemTransfer)
      })()

      await vi.waitFor(() => expect(planning.text()).toContain(en['transfer.importing.preparing']))
      expect(planning.text()).not.toMatch(/\d+ of \d+/)
      expect(planning.get('[role="progressbar"]').attributes('aria-valuenow')).toBeUndefined()
      planning.unmount()
    },
  )
})

describe('SystemTransfer running import that cannot be read', () => {
  it('says so and reads again at once on request', async () => {
    let down = true
    let reads = 0
    unregisterAll.push(
      registerEndpoint('/api/admin/schema', {
        method: 'GET',
        handler: () => schema(['createTransferUpload', 'readTransferJob', 'readTransferReport', 'cancelTransferJob']),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/transfer/jobs/job-1', {
        method: 'GET',
        handler: () => {
          reads += 1
          if (down) throw createError({ statusCode: 500 })
          return job({
            phase: 'importing',
            conflictMode: 'skip',
            wave: 1,
            step: { current: 1, total: 2 },
            progress: { total: 10, settled: 4 },
          })
        },
      }),
    )
    await useSchema().load()
    useTransferTracker().track('job-1')
    useTransferTracker().job.value = job({
      phase: 'importing',
      conflictMode: 'skip',
      wave: 1,
      step: { current: 1, total: 2 },
      progress: { total: 10, settled: 4 },
    })
    const importing = await mountSuspended(SystemTransfer, { attachTo: document.body })
    await vi.waitFor(() => expect(importing.text()).toContain(en['transfer.error.state']), {
      timeout: 8000,
      interval: 100,
    })
    expect(importing.text()).toContain(en['transfer.error.retrying'])

    down = false
    const before = reads
    const retry = importing.findAll('button').find((button) => button.text() === en['common.retry'])!
    expect(retry.element.parentElement?.className).toBe('ui-alert__actions')
    await retry.trigger('click')

    await vi.waitFor(() => expect(importing.text()).not.toContain(en['transfer.error.state']))
    expect(reads).toBeGreaterThan(before)
    await vi.waitFor(() => expect(importing.text()).toContain(en['common.reloaded']))
    expect(document.activeElement?.textContent).toBe(en['transfer.import.title'])
    importing.unmount()
  }, 15_000)
})

describe('SystemTransfer import once the session has expired', () => {
  it('offers to sign in in a new tab in place of a retry while unsaved input holds the view', async () => {
    const running = job({
      phase: 'importing',
      conflictMode: 'skip',
      wave: 1,
      step: { current: 1, total: 2 },
      progress: { total: 10, settled: 4 },
    })
    unregisterAll.push(
      registerEndpoint('/api/admin/schema', {
        method: 'GET',
        handler: () => schema(['createTransferUpload', 'readTransferJob', 'readTransferReport', 'cancelTransferJob']),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/transfer/jobs/job-1', {
        method: 'GET',
        handler: (event) => {
          setResponseStatus(event, 401)
          return { error: 'x', code: 'UNAUTHENTICATED' }
        },
      }),
    )
    const holding = await mountSuspended(
      defineComponent({
        setup() {
          useUnsavedInput(() => true, { guard: true })
          return () => h('div')
        },
      }),
    )
    onTestFinished(() => holding.unmount())
    await useSchema().load()
    useTransferTracker().track('job-1')
    useTransferTracker().job.value = running
    const importing = await mountSuspended(SystemTransfer, { attachTo: document.body })
    onTestFinished(() => importing.unmount())
    await vi.waitFor(() => expect(importing.find('.session-notice').exists()).toBe(true), {
      timeout: 8000,
      interval: 100,
    })
    expect(importing.text()).not.toContain(en['transfer.error.state'])
    expect(importing.findAll('button').map((button) => button.text())).not.toContain(en['common.retry'])
  }, 15_000)
})

describe('SystemTransfer report of a cancelled import', () => {
  async function reported(current: TransferJob, items: TransferReportItem[]) {
    unregisterAll.push(
      registerEndpoint('/api/admin/schema', {
        method: 'GET',
        handler: () => schema(['createTransferUpload', 'readTransferJob', 'readTransferReport']),
      }),
    )
    unregisterAll.push(registerEndpoint('/api/admin/transfer/jobs/job-1', { method: 'GET', handler: () => current }))
    unregisterAll.push(
      registerEndpoint('/api/admin/transfer/jobs/job-1/report', {
        method: 'GET',
        handler: () => ({ items, total: items.length }),
      }),
    )
    await useSchema().load()
    useTransferTracker().track('job-1')
    return mountSuspended(SystemTransfer)
  }

  it.each([
    [{ cancelled: 20, failed: 4 }, true],
    [{ failed: 4 }, false],
  ])('counts the cancelled entries in a column of their own only when there are some: %j', async (counts, shown) => {
    const wrapper = await reported(
      job({ phase: 'cancelled', conflictMode: 'skip', summary: { 'content.pages': counts } }),
      [item(1, { outcome: 'failed' })],
    )

    await vi.waitFor(() => expect(wrapper.text()).toContain(en['transfer.report.problems']))
    const headings = wrapper.findAll('th[scope="col"]').map((cell) => cell.text())
    expect(headings.includes(en['transfer.status.cancelled'])).toBe(shown)
    if (shown) expect(wrapper.findAll('tbody td').map((cell) => cell.text())).toContain('20')
    wrapper.unmount()
  })
})

describe('System tab for import and export', () => {
  it('appears after the users tab for an account with either transfer right and stays hidden without both', async () => {
    for (const [names, shown] of [
      [['createTransferUpload'], true],
      [['startTransferExport'], true],
      [[], false],
    ] as const) {
      const unregister = registerEndpoint('/api/admin/schema', {
        method: 'GET',
        handler: () => ({
          ...schema([...names]),
          capabilities: { ...schema([...names]).capabilities, listUsers: { method: 'GET', path: '/admin/users' } },
        }),
      })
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
  const base = {
    open: true,
    mode: 'import' as const,
    broken: 0,
    hiddenBlocks: 0,
    revisions: false,
    busy: false,
    error: null,
    areaOf: () => 'Pages',
  }

  it('names every entry an overwrite replaces and starts only after the editor ticks that it understood', async () => {
    const replacements = [
      item(2, { check: 'changed', overwrite: { action: 'replace', reason: null, requires: [] } }),
      item(5, { check: 'conflict', reason: 'conflict', overwrite: { action: 'replace', reason: null, requires: [] } }),
    ]
    const wrapper = await mountSuspended(TransferImportConfirm, {
      props: {
        ...base,
        choice: { conflictMode: 'overwrite', includeBroken: false, removeHiddenBlocks: false, removeUndeclared: false },
        replaced: 2,
        replacements,
      },
      attachTo: document.body,
    })
    const dialog = () => document.body.querySelector('[role="dialog"]')
    await vi.waitFor(() => expect(dialog()).not.toBeNull())
    const text = dialog()?.textContent ?? ''
    expect(text).toContain('2 existing entries will be replaced.')
    expect(text).toContain(en['transfer.confirm.replacedLost'])
    expect(text).toContain('Page 2 (EN)')
    expect(text).toContain('Page 5 (EN)')
    const start = [...document.body.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === en['transfer.confirm.start'],
    )
    expect(start?.disabled).toBe(true)
    expect(document.body.querySelector('.ui-dialog__footer .transfer-confirm__tick')).not.toBeNull()
    document.body.querySelector<HTMLInputElement>('.transfer-confirm__tick input')?.click()
    await vi.waitFor(() => expect(start?.disabled).toBe(false))
    wrapper.unmount()
  })

  it('asks for no tick and names nothing when the import leaves existing entries as they are', async () => {
    const wrapper = await mountSuspended(TransferImportConfirm, {
      props: {
        ...base,
        choice: { conflictMode: 'skip', includeBroken: false, removeHiddenBlocks: false, removeUndeclared: false },
        replaced: 0,
        replacements: [],
      },
      attachTo: document.body,
    })
    await vi.waitFor(() => expect(document.body.querySelector('[role="dialog"]')).not.toBeNull())
    expect(document.body.querySelector('.transfer-confirm__tick')).toBeNull()
    expect(document.body.querySelector('.transfer-confirm__list')).toBeNull()
    wrapper.unmount()
  })
})

describe('SystemTransfer offers what the server says', () => {
  async function opened(current: TransferJob, items: TransferReportItem[]) {
    unregisterAll.push(
      registerEndpoint('/api/admin/schema', {
        method: 'GET',
        handler: () => schema(['createTransferUpload', 'readTransferJob', 'readTransferReport', 'cancelTransferJob']),
      }),
    )
    unregisterAll.push(registerEndpoint('/api/admin/transfer/jobs/job-1', { method: 'GET', handler: () => current }))
    unregisterAll.push(
      registerEndpoint('/api/admin/transfer/jobs/job-1/report', {
        method: 'GET',
        handler: () => ({ items, total: 1500 }),
      }),
    )
    await useSchema().load()
    useTransferTracker().track('job-1')
    return mountSuspended(SystemTransfer)
  }

  const reset = () => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useTransferTracker().track(null)
    useSchema().clear()
  }

  it('offers to import entries with broken links from the count of the check, not from the entries it lists', async () => {
    const beyond = await opened(job({ broken: brokenCounts(3, 3) }), [item(1, {})])
    await vi.waitFor(() => expect(beyond.text()).toContain(en['transfer.checked.import']))
    expect(beyond.text()).toContain(en['transfer.checked.includeBroken'])
    beyond.unmount()
    reset()

    const none = await opened(job({ broken: brokenCounts(0, 0) }), [
      item(1, { problems: { broken: [{ field: 'related', id: 'gone', target: 'pages', via: 'field' }] } }),
    ])
    await vi.waitFor(() => expect(none.text()).toContain(en['transfer.checked.import']))
    expect(none.text()).not.toContain(en['transfer.checked.includeBroken'])
    none.unmount()
  })

  it('lists what a staged file holds as one line per area, with the number beside its name', async () => {
    const wrapper = await opened(
      job({
        phase: 'staged',
        mode: null,
        summary: null,
        counts: { content: { pages: 3 }, media: 1, framing: 0, users: 0 },
      }),
      [],
    )
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['transfer.staged.check']))
    const facts = wrapper.get('.ui-fact-list')
    expect(facts.findAll('dt').map((term) => term.text())).toEqual(['Pages', en['transfer.area.media']])
    expect(facts.findAll('dd').map((value) => value.text())).toEqual(['3 entries', '1 entry'])
    expect(wrapper.find('table').exists()).toBe(false)
    wrapper.unmount()
    reset()
  })

  it('offers to leave hidden blocks of the file out only when the staged job names block fields', async () => {
    const staged = (omittableBlockFields: Record<string, string[]> | null) =>
      job({ phase: 'staged', mode: null, summary: null, omittableBlockFields })
    const offered = await opened(staged({ pages: ['body'] }), [])
    await vi.waitFor(() => expect(offered.text()).toContain(en['transfer.staged.check']))
    expect(offered.text()).toContain(en['transfer.staged.omitHiddenBlocks'])
    offered.unmount()
    reset()

    const refused = await opened(staged({}), [])
    await vi.waitFor(() => expect(refused.text()).toContain(en['transfer.staged.check']))
    expect(refused.text()).not.toContain(en['transfer.staged.omitHiddenBlocks'])
    refused.unmount()
  })

  const exportSchema = (): AdminSchema => {
    const base = schema(['startTransferExport', 'readTransferExport'])
    return {
      ...base,
      collections: [
        {
          name: 'pages',
          mode: 'multi',
          translatable: true,
          routed: false,
          published: false,
          hasSlug: false,
          seo: false,
          status: false,
          layoutField: false,
          blocks: { enabled: false },
          editor: 'fields',
          nav: true,
          placement: 'rail',
          fields: {},
          capabilities: { listAll: { method: 'GET', path: '/admin/pages' } },
        },
      ],
      capabilities: {
        ...base.capabilities,
        listMedia: { method: 'GET', path: '/admin/media' },
        listUsers: { method: 'GET', path: '/admin/users' },
        describeTransferExport: { method: 'POST', path: '/admin/transfer/exports/describe' },
      },
    }
  }

  it('offers to leave hidden blocks out of an export when the server says the choice allows it, and sends it along', async () => {
    const asked: unknown[] = []
    const started: unknown[] = []
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => exportSchema() }))
    unregisterAll.push(
      registerEndpoint('/api/admin/transfer/exports/describe', {
        method: 'POST',
        handler: async (event) => {
          const body: unknown = await readBody(event)
          asked.push(body)
          return { omittableBlockFields: { pages: ['body'] } }
        },
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/transfer/exports', {
        method: 'POST',
        handler: async (event) => {
          started.push(await readBody(event))
          return { ...job({ phase: 'exporting' }), kind: 'export', id: 'exp-1' }
        },
      }),
    )
    await useSchema().load()
    const described = spyOnTimer('setTimeout')
    const wrapper = await mountSuspended(SystemTransfer)
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['transfer.export.omitHiddenBlocks']))
    expect(described()).toContain(250)
    expect(asked.length).toBeGreaterThan(0)
    await wrapper.get('[role="switch"]').trigger('click')
    const polled = spyOnTimer('setTimeout')
    await wrapper
      .findAll('button')
      .find((button) => button.text() === en['transfer.export.start'])
      ?.trigger('click')
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['transfer.export.cancel']))
    expect(polled()).toContain(1500)
    expect(started).toHaveLength(1)
    expect(started[0]).toMatchObject({ omitHiddenBlocks: true })
    wrapper.unmount()
  })

  it.each(['exporting', 'finished'] as const)(
    'asks before a navigation leaves an export that is %s behind',
    async (phase) => {
      unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => exportSchema() }))
      unregisterAll.push(
        registerEndpoint('/api/admin/transfer/exports/describe', {
          method: 'POST',
          handler: () => ({ omittableBlockFields: {} }),
        }),
      )
      unregisterAll.push(
        registerEndpoint('/api/admin/transfer/exports', {
          method: 'POST',
          handler: () => ({ ...job({ phase }), kind: 'export', id: 'exp-1' }),
        }),
      )
      await useSchema().load()
      const wrapper = await mountOnPage(SystemTransfer)
      await vi.waitFor(() => expect(wrapper.text()).toContain(en['transfer.export.start']))
      expect(tabCloseWarns()).toBe(false)

      await wrapper
        .findAll('button')
        .find((button) => button.text() === en['transfer.export.start'])
        ?.trigger('click')
      await vi.waitFor(() => expect(wrapper.text()).not.toContain(en['transfer.export.lead']))

      expect(tabCloseWarns()).toBe(true)
      expect(await leaveAndStay(wrapper.vm.$router)).toMatchObject({
        title: en['ask.export.title'],
        keep: en['ask.codes.keep'],
      })
    },
  )

  it('asks as leaving does before "again" drops an export that was not saved', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => exportSchema() }))
    unregisterAll.push(
      registerEndpoint('/api/admin/transfer/exports/describe', {
        method: 'POST',
        handler: () => ({ omittableBlockFields: {} }),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/transfer/exports', {
        method: 'POST',
        handler: () => ({ ...job({ phase: 'finished' }), kind: 'export', id: 'exp-1' }),
      }),
    )
    await useSchema().load()
    const wrapper = await mountOnPage(SystemTransfer)
    const press = async (label: string) => {
      await vi.waitFor(() => expect(wrapper.findAll('button').some((button) => button.text() === label)).toBe(true))
      await wrapper
        .findAll('button')
        .find((button) => button.text() === label)
        ?.trigger('click')
    }
    await press(en['transfer.export.start'])

    await press(en['transfer.export.again'])
    expect(await replyToQuestion(false)).toMatchObject({ title: en['ask.export.title'] })
    await flushPromises()
    expect(wrapper.text()).toContain(en['transfer.export.ready'])

    await press(en['transfer.export.again'])
    await replyToQuestion(true)
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['transfer.export.lead']))
  })

  it('asks about the chosen file when a navigation would stop an import upload', async () => {
    unregisterAll.push(
      registerEndpoint('/api/admin/schema', {
        method: 'GET',
        handler: () => schema(['createTransferUpload', 'readTransferJob']),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/transfer/uploads', { method: 'POST', handler: () => new Promise(() => {}) }),
    )
    await useSchema().load()
    const wrapper = await mountOnPage(SystemTransfer)
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['transfer.upload.start']))

    const input = wrapper.get('input[type="file"]')
    Object.defineProperty(input.element, 'files', { value: [new File(['x'], 'site.zip')], configurable: true })
    await input.trigger('change')
    await wrapper
      .findAll('button')
      .find((button) => button.text() === en['transfer.upload.start'])
      ?.trigger('click')
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['transfer.upload.stay']))

    expect(await leaveAndStay(wrapper.vm.$router)).toMatchObject({
      title: en['ask.importUpload.title'],
      text: en['ask.importUpload.text'],
      confirm: en['ask.upload.confirm'],
    })
    wrapper.unmount()
  })

  it('keeps asking while a download in parts has not saved the file, and stops once it has', async () => {
    let broken = true
    const saved = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:saved')
    const base = exportSchema()
    const withDownload = {
      ...base,
      capabilities: {
        ...base.capabilities,
        downloadTransferExport: { method: 'GET', path: '/admin/transfer/exports/:id/download' },
      },
    }
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => withDownload }))
    unregisterAll.push(
      registerEndpoint('/api/admin/transfer/exports/describe', {
        method: 'POST',
        handler: () => ({ omittableBlockFields: {} }),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/transfer/exports', {
        method: 'POST',
        handler: () => ({ ...job({ phase: 'finished', parts: 2 }), kind: 'export', id: 'exp-1' }),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/transfer/exports/exp-1/download', {
        method: 'GET',
        handler: (event) => {
          if (broken && event.path.endsWith('part=1')) throw createError({ statusCode: 500 })
          return 'part'
        },
      }),
    )
    await useSchema().load()
    const wrapper = await mountOnPage(SystemTransfer)
    const press = async (label: string) => {
      await vi.waitFor(() => expect(wrapper.findAll('button').some((button) => button.text() === label)).toBe(true))
      await wrapper
        .findAll('button')
        .find((button) => button.text() === label)
        ?.trigger('click')
    }
    await press(en['transfer.export.start'])
    await press(en['transfer.export.download'])
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['transfer.error.download']))

    expect(tabCloseWarns()).toBe(true)
    expect(await leaveAndStay(wrapper.vm.$router)).toMatchObject({ title: en['ask.export.title'] })

    broken = false
    await press(en['transfer.export.download'])
    await vi.waitFor(() => expect(saved).toHaveBeenCalled())
    await flushPromises()

    expect(tabCloseWarns()).toBe(false)
    saved.mockRestore()
  })

  it('withdraws the offer once the changed choice is answered with nothing to omit and sends no stale omitHiddenBlocks', async () => {
    const started: unknown[] = []
    const later: { answer: () => void } = { answer: () => undefined }
    let calls = 0
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => exportSchema() }))
    unregisterAll.push(
      registerEndpoint('/api/admin/transfer/exports/describe', {
        method: 'POST',
        handler: async () => {
          calls += 1
          if (calls === 1) return { omittableBlockFields: { pages: ['body'] } }
          await new Promise<void>((resolve) => {
            later.answer = resolve
          })
          return { omittableBlockFields: {} }
        },
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/transfer/exports', {
        method: 'POST',
        handler: async (event) => {
          started.push(await readBody(event))
          return { ...job({ phase: 'exporting' }), kind: 'export', id: 'exp-1' }
        },
      }),
    )
    await useSchema().load()
    const wrapper = await mountSuspended(SystemTransfer)
    await vi.waitFor(() => expect(wrapper.find('[role="switch"]').exists()).toBe(true))
    await wrapper.get('[role="switch"]').trigger('click')
    const media = wrapper.findAll('label').find((label) => label.text() === en['transfer.area.media'])
    await media?.get('input').setValue(false)
    expect(wrapper.find('[role="switch"]').exists()).toBe(true)
    await wrapper
      .findAll('button')
      .find((button) => button.text() === en['transfer.export.start'])
      ?.trigger('click')
    await vi.waitFor(() => expect(calls).toBe(2))
    later.answer()
    await vi.waitFor(() => expect(started).toHaveLength(1))
    expect(started[0]).not.toHaveProperty('omitHiddenBlocks')
    expect(wrapper.find('[role="switch"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('does not offer to leave hidden blocks out of an export the server says it cannot leave them out of', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => exportSchema() }))
    let answered = 0
    unregisterAll.push(
      registerEndpoint('/api/admin/transfer/exports/describe', {
        method: 'POST',
        handler: () => {
          answered += 1
          return { omittableBlockFields: {} }
        },
      }),
    )
    await useSchema().load()
    const wrapper = await mountSuspended(SystemTransfer)
    await vi.waitFor(() => expect(answered).toBeGreaterThan(0))
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(wrapper.text()).not.toContain(en['transfer.export.omitHiddenBlocks'])
    wrapper.unmount()
  })
})

describe('SystemTransfer while a check is starting', () => {
  it('follows the check after the editor left and came back before the answer', async () => {
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    let current = job({ phase: 'staged' })
    let reads = 0
    unregisterAll.push(
      registerEndpoint('/api/admin/schema', {
        method: 'GET',
        handler: () => ({
          ...schema(['createTransferUpload', 'readTransferJob', 'readTransferReport', 'cancelTransferJob']),
          capabilities: {
            ...schema(['createTransferUpload', 'readTransferJob', 'readTransferReport', 'cancelTransferJob'])
              .capabilities,
            checkTransferJob: { method: 'POST', path: '/admin/transfer/jobs/:id/check' },
          },
        }),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/transfer/jobs/job-1', {
        method: 'GET',
        handler: () => {
          reads += 1
          return current
        },
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/transfer/jobs/job-1/report', {
        method: 'GET',
        handler: () => ({ items: [], total: 0 }),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/transfer/jobs/job-1/check', {
        method: 'POST',
        handler: async () => {
          await gate
          current = job({ phase: 'checking' })
          return current
        },
      }),
    )
    await useSchema().load()
    useTransferTracker().track('job-1')
    let api: ReturnType<typeof useTransferImport> | undefined
    const Probe = defineComponent({
      setup() {
        api = useTransferImport((area) => area)
        return () => h('div')
      },
    })

    const left = await mountSuspended(Probe)
    await vi.waitFor(() => expect(api?.step.value).toBe('staged'))
    const checking = api?.check('migration', false)
    left.unmount()
    const back = await mountSuspended(Probe)
    await nextTick()
    release()
    await checking
    current = job({ phase: 'checked' })

    await vi.waitFor(() => expect(api?.step.value).toBe('checked'), { timeout: 4000 })
    expect(reads).toBeGreaterThan(1)
    back.unmount()
  }, 10000)
})
