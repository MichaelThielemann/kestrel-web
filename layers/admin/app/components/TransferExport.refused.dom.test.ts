import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { getQuery, setResponseStatus } from 'h3'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema, TransferExportJob, TransferReportItem } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import { useSchema } from '../composables/useSchema'
import TransferExport from './TransferExport.vue'

const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [
    {
      name: 'pages',
      mode: 'multi',
      translatable: true,
      routed: true,
      published: false,
      hasSlug: true,
      seo: false,
      status: false,
      layoutField: false,
      blocks: { enabled: false },
      editor: 'fields',
      nav: true,
      placement: 'rail',
      fields: { parent: { type: 'ref', required: false, unique: false, localized: false, label: 'Parent page' } },
      capabilities: {
        list: { method: 'GET', path: '/admin/pages' },
        readAny: { method: 'GET', path: '/admin/pages/:id' },
      },
    },
    {
      name: 'site',
      mode: 'single',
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
      fields: { home: { type: 'ref', required: false, unique: false, localized: false, label: 'Home page' } },
      capabilities: { get: { method: 'GET', path: '/admin/site' }, update: { method: 'PUT', path: '/admin/site' } },
    },
  ],
  features: [],
  capabilities: {
    listUsers: { method: 'GET', path: '/users' },
    updateUser: { method: 'PATCH', path: '/users/:id' },
    listMedia: { method: 'GET', path: '/media' },
    startTransferExport: { method: 'POST', path: '/admin/transfer/exports' },
    readTransferExport: { method: 'GET', path: '/admin/transfer/exports/:id' },
    readTransferExportReport: { method: 'GET', path: '/admin/transfer/exports/:id/report' },
    downloadTransferExport: { method: 'GET', path: '/admin/transfer/exports/:id/parts' },
  },
}

const failed = boundaryCast<TransferExportJob>(
  {
    id: 'export-1',
    phase: 'failed',
    parts: 0,
    size: 0,
    progress: null,
    expiresAt: null,
    failure: { reason: 'invalid-entry', message: 'raw server text', member: 'users.ndjson' },
  },
  'host',
)

function account(
  entry: number,
  fields: { field: string; message: string; limit?: number }[],
  label = `user-${entry}`,
): TransferReportItem {
  return {
    entry,
    area: 'users',
    collection: null,
    locale: null,
    label,
    check: null,
    outcome: 'failed',
    reason: null,
    notes: [],
    problems: {},
    attempts: 0,
    passes: [],
    sourceId: `u${entry}`,
    targetId: null,
    overwrite: null,
    failure: { code: 'VALIDATION', reason: 'invalid-entry', message: 'raw server text', fields },
  }
}

const long = { field: 'username', message: 'has 205 characters, more than the 200 allowed', limit: 200 }
const unregister: (() => void)[] = []
let report: TransferReportItem[] = []
let asked: unknown[] = []

beforeEach(async () => {
  asked = []
  unregister.push(
    registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }),
    registerEndpoint('/api/admin/transfer/exports', { method: 'POST', handler: () => failed }),
    registerEndpoint('/api/admin/transfer/exports/export-1', { method: 'GET', handler: () => failed }),
    registerEndpoint('/api/admin/transfer/exports/export-1/report', {
      method: 'GET',
      handler: (event) => {
        const { limit, offset } = getQuery(event)
        asked.push([Number(limit), Number(offset)])
        return { items: report.slice(Number(offset), Number(offset) + Number(limit)), total: report.length }
      },
    }),
  )
  await useSchema().load()
})

afterEach(() => {
  unregister.splice(0).forEach((stop) => stop())
  useSchema().clear()
})

async function exported() {
  const wrapper = await mountSuspended(TransferExport, { attachTo: document.body })
  onTestFinished(() => wrapper.unmount())
  await wrapper
    .findAll('button')
    .find((button) => button.text() === en['transfer.export.start'])!
    .trigger('click')
  await vi.waitFor(() => expect(wrapper.text()).toContain(en['transfer.export.unreadable']), 4000)
  return wrapper
}

describe('an export the server refuses because an import could not read it back', () => {
  it('names every account with the field, the cause, the fix and a way to it', async () => {
    report = [
      account(1, [long]),
      account(
        2,
        [{ field: 'roles.0', message: 'has 201 characters, more than the 200 allowed', limit: 200 }, long],
        'n'.repeat(200),
      ),
    ]
    const wrapper = await exported()
    await vi.waitFor(() => expect(wrapper.findAll('.transfer-entries__item')).toHaveLength(2))

    const [one, two] = wrapper.findAll('.transfer-entries__item')
    expect(one!.text()).toContain('user-1')
    expect(one!.text()).toContain('The username is longer than 200 characters.')
    expect(one!.text()).toContain('Shorten the username.')
    expect(one!.get('a').attributes('href')).toBe('/admin/system?tab=users&account=u1')
    expect(two!.findAll('.ui-message-lines__block').map((block) => block.text())).toEqual([
      expect.stringContaining('The name of the role is longer than 200 characters.'),
      expect.stringContaining('The username is longer than 200 characters.'),
    ])
    expect(two!.get('.transfer-entries__title').text()).toMatch(/^n{40}…n{39}/)
    expect(wrapper.text()).toContain(en['transfer.export.unreadable.fix'])
    expect(wrapper.text()).not.toMatch(/raw server text|more than the 200 allowed/)
    expect(wrapper.find('.transfer-entries__more').exists()).toBe(false)
  })

  it('shows the first of many, how many are left, and all of them on request', async () => {
    report = Array.from({ length: 120 }, (_, i) => account(i + 1, [long]))
    const wrapper = await exported()
    await vi.waitFor(() => expect(wrapper.findAll('.transfer-entries__item')).toHaveLength(50))
    expect(wrapper.text()).toContain('Entries concerned: 120')
    expect(wrapper.get('.transfer-entries__more').text()).toContain('And 70 more.')
    for (const shown of [100, 120]) {
      await wrapper.get('.transfer-entries__more button').trigger('click')
      await vi.waitFor(() => expect(wrapper.findAll('.transfer-entries__item')).toHaveLength(shown))
    }
    expect(wrapper.find('.transfer-entries__more').exists()).toBe(false)
    expect(asked).toEqual([
      [50, 0],
      [50, 50],
      [50, 100],
    ])
  })

  it('lists the entries whose reference fields hold no reference, each with those fields and a way to it', async () => {
    const wrong = (locale: string) => ({
      field: `locales.${locale}.parent`,
      message: '"no id" is not an id (a lower-case UUID)',
    })
    const page: TransferReportItem = {
      ...account(1, [], 'About'),
      area: 'content',
      collection: 'pages',
      sourceId: 'p1',
      failure: {
        code: 'VALIDATION',
        reason: 'not-a-reference',
        message: 'raw server text',
        fields: [wrong('en'), wrong('de')],
      },
    }
    report = [page, { ...page, entry: 2, label: null, collection: 'site', sourceId: 'site' }]
    unregister.push(
      registerEndpoint('/api/admin/transfer/exports', {
        method: 'POST',
        handler: () => ({
          ...failed,
          failure: { reason: 'not-a-reference', message: 'raw server text', member: 'content/pages.jsonl' },
        }),
      }),
    )
    const wrapper = await mountSuspended(TransferExport, { attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await wrapper
      .findAll('button')
      .find((button) => button.text() === en['transfer.export.start'])
      ?.trigger('click')
    await vi.waitFor(() => expect(wrapper.findAll('.transfer-entries__item')).toHaveLength(2), 4000)

    const [one, single] = wrapper.findAll('.transfer-entries__item')
    expect(one!.text()).toContain('About')
    expect(one!.text()).toContain(en['transfer.reason.not-a-reference'])
    expect(one!.text()).toContain('Parent page (EN)')
    expect(one!.text()).toContain('Parent page (DE)')
    expect(one!.get('a').attributes('href')).toBe('/admin/pages/p1')
    expect(single!.get('a').attributes('href')).toBe('/admin/site')
    expect(wrapper.text()).toContain(en['transfer.refused.not-a-reference.fix'])
    expect(wrapper.text()).not.toMatch(/raw server text|lower-case UUID/)
  })

  it('says that somebody else created the export whose file is refused', async () => {
    unregister.push(
      registerEndpoint('/api/admin/transfer/exports', {
        method: 'POST',
        handler: () => ({ ...failed, id: 'export-2', phase: 'finished', parts: 1, size: 2048, failure: null }),
      }),
      registerEndpoint('/api/admin/transfer/exports/export-2/parts', {
        method: 'GET',
        handler: (event) => {
          setResponseStatus(event, 403)
          return {
            error: 'transfer/default: only the user who started the export can download it',
            code: 'FORBIDDEN',
            step: 'transfer.exportPart',
            details: { reason: 'creator' },
          }
        },
      }),
    )
    const wrapper = await mountSuspended(TransferExport, { attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    const press = (label: string) =>
      wrapper
        .findAll('button')
        .find((button) => button.text() === label)
        ?.trigger('click')
    await press(en['transfer.export.start'])
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['transfer.export.ready']), 4000)
    await press(en['transfer.export.download'])
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['transfer.export.foreign']))
    expect(wrapper.text()).toContain(en['transfer.export.foreign.fix'])
    expect(
      wrapper
        .findAll('.ui-alert')
        .find((alert) => alert.text().includes(en['transfer.export.foreign']))
        ?.classes(),
    ).toContain('ui-alert--warning')
  })

  it('says that somebody else created the export, without a name and without another try', async () => {
    unregister.push(
      registerEndpoint('/api/admin/transfer/exports/export-1/report', {
        method: 'GET',
        handler: (event) => {
          setResponseStatus(event, 403)
          return {
            error: 'transfer/default: only the user who started the export can read its report',
            code: 'FORBIDDEN',
            step: 'transfer.exportReport',
            details: { reason: 'creator' },
          }
        },
      }),
    )
    const wrapper = await exported()
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['transfer.export.foreign']))
    expect(wrapper.text()).toContain(en['transfer.error.report'])
    expect(wrapper.text()).toContain(en['transfer.export.foreign.fix'])
    expect(
      wrapper
        .findAll('.ui-alert')
        .find((alert) => alert.text().includes(en['transfer.export.foreign']))
        ?.classes(),
    ).toContain('ui-alert--warning')
    expect(wrapper.text()).not.toMatch(/only the user|Only the user/)
    expect(wrapper.findAll('button').some((button) => button.text() === en['bulkJob.resultReload'])).toBe(false)
  })

  it('says when the report cannot be loaded, and loads it again', async () => {
    report = [account(1, [long])]
    let fails = true
    unregister.push(
      registerEndpoint('/api/admin/transfer/exports/export-1/report', {
        method: 'GET',
        handler: (event) => {
          if (!fails) return { items: report, total: 1 }
          setResponseStatus(event, 500)
          return { error: 'broken', code: 'INTERNAL' }
        },
      }),
    )
    const wrapper = await exported()
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['transfer.error.report']))
    fails = false
    await wrapper
      .findAll('button')
      .find((button) => button.text() === en['bulkJob.resultReload'])!
      .trigger('click')
    await vi.waitFor(() => expect(wrapper.findAll('.transfer-entries__item')).toHaveLength(1))
    expect(wrapper.text()).not.toContain(en['transfer.error.report'])
  })
})
