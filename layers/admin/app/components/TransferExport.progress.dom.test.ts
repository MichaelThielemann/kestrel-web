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
let mounted: { unmount: () => void } | undefined

afterEach(() => {
  mounted?.unmount()
  mounted = undefined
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

describe('export progress once the session has expired', () => {
  it('offers to sign in in a new tab and follows the export again on the way back', async () => {
    let signedIn = false
    const job = { id: 'e1', phase: 'exporting', progress: { settled: 1, total: 4 } }
    unregister.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregister.push(registerEndpoint('/api/admin/transfer/exports', { method: 'POST', handler: () => job }))
    unregister.push(
      registerEndpoint('/api/admin/transfer/exports/e1', {
        method: 'GET',
        handler: (event) => {
          if (signedIn) return job
          setResponseStatus(event, 401)
          return { error: 'x', code: 'UNAUTHENTICATED' }
        },
      }),
    )
    await useSchema().load()
    const wrapper = await mountSuspended(TransferExport, { attachTo: document.body })
    mounted = wrapper
    await wrapper
      .findAll('button')
      .find((button) => button.text() === en['transfer.export.start'])!
      .trigger('click')
    const notice = () => wrapper.find('.session-notice')
    await vi.waitFor(() => expect(notice().exists()).toBe(true), { timeout: 8000 })

    expect(notice().classes()).toContain('ui-alert--warning')
    expect(notice().text()).toContain(en['error.sessionExpired'])
    expect(notice().get('a').text()).toBe(en['session.signInNewTab'])
    expect(notice().get('a').attributes('target')).toBe('_blank')
    expect(wrapper.find('[data-test="export-unreachable"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="export-read-retry"]').exists()).toBe(false)
    expect(wrapper.find('[role="progressbar"]').exists()).toBe(true)

    signedIn = true
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.waitFor(() => expect(notice().exists()).toBe(false), { timeout: 1000 })
  }, 15_000)
})

describe('export progress of an export that may not be read', () => {
  async function forbidden(details?: Record<string, string>) {
    unregister.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    const job = { id: 'e1', phase: 'exporting', progress: { settled: 1, total: 4 } }
    unregister.push(registerEndpoint('/api/admin/transfer/exports', { method: 'POST', handler: () => job }))
    unregister.push(
      registerEndpoint('/api/admin/transfer/exports/e1', {
        method: 'GET',
        handler: (event) => {
          setResponseStatus(event, 403)
          return { error: 'x', code: 'FORBIDDEN', ...(details ? { details } : {}) }
        },
      }),
    )
    await useSchema().load()
    const wrapper = await mountSuspended(TransferExport, { attachTo: document.body })
    mounted = wrapper
    await wrapper
      .findAll('button')
      .find((button) => button.text() === en['transfer.export.start'])!
      .trigger('click')
    const note = () => wrapper.find('[data-test="export-unreachable"]')
    await vi.waitFor(() => expect(note().exists()).toBe(true), { timeout: 8000 })
    return { wrapper, note }
  }

  it('warns with a fix and offers a new export in place of the progress', async () => {
    const { wrapper, note } = await forbidden()

    expect(note().classes()).toContain('ui-alert--warning')
    expect(note().text()).toContain(en['transfer.error.exportState.forbidden.fix'])
    expect(wrapper.find('[role="progressbar"]').exists()).toBe(false)
    const labels = wrapper.findAll('button').map((button) => button.text())
    expect(labels).toContain(en['transfer.export.again'])
    expect(labels).not.toContain(en['transfer.export.cancel'])
    expect(labels).not.toContain(en['common.retry'])

    await wrapper
      .findAll('button')
      .find((button) => button.text() === en['transfer.export.again'])!
      .trigger('click')
    await vi.waitFor(() => expect(note().exists()).toBe(false))
    expect(wrapper.text()).toContain(en['transfer.export.lead'])
  }, 15_000)

  it('says that somebody else created it', async () => {
    const { note } = await forbidden({ reason: 'creator' })

    expect(note().text()).toContain(en['transfer.export.foreign'])
    expect(note().text()).toContain(en['transfer.export.foreign.fix'])
  }, 15_000)
})
