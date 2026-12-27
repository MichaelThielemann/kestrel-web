import { flushPromises } from '@vue/test-utils'
import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import type { AdminSchema, MediaReconcileReport } from '#kestrel-admin/types/api'
import { useSchema } from '../composables/useSchema'
import SystemMediaReconcile from './SystemMediaReconcile.vue'

const schema = (capabilities: AdminSchema['capabilities']): AdminSchema => ({
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: [],
  capabilities,
})
const both: AdminSchema['capabilities'] = {
  reconcileMediaReport: { method: 'GET', path: '/admin/media/reconcile' },
  reconcileMediaDelete: { method: 'POST', path: '/admin/media/reconcile/delete' },
}
const clean: MediaReconcileReport = { blobsWithoutRow: [], legacyKeys: [], rowsWithoutBlob: [] }
const findings: MediaReconcileReport = {
  blobsWithoutRow: ['media/a.png', 'media/b.png'],
  legacyKeys: [],
  rowsWithoutBlob: [],
}

function button(root: ParentNode, label: string): HTMLButtonElement {
  const found = [...root.querySelectorAll<HTMLButtonElement>('button')].find(
    (candidate) => candidate.textContent?.trim() === label,
  )
  if (!found) throw new Error(`no button "${label}"`)
  return found
}

function dialog(): Element {
  const found = document.querySelector('.ui-dialog__content')
  if (!found) throw new Error('no dialog open')
  return found
}

describe('SystemMediaReconcile', () => {
  const unregisterAll: (() => void)[] = []

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useSchema().clear()
  })

  async function mountWith(
    capabilities: AdminSchema['capabilities'],
    report: () => MediaReconcileReport = () => clean,
    remove: () => MediaReconcileReport = () => clean,
  ) {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema(capabilities) }))
    unregisterAll.push(registerEndpoint('/api/admin/media/reconcile', { method: 'GET', handler: report }))
    unregisterAll.push(registerEndpoint('/api/admin/media/reconcile/delete', { method: 'POST', handler: remove }))
    await useSchema().load()
    return mountSuspended(SystemMediaReconcile, { attachTo: document.body })
  }

  it('shows no check and no delete button without the capabilities', async () => {
    const wrapper = await mountWith({})
    expect(wrapper.findAll('.ui-button')).toHaveLength(0)
    expect(wrapper.text()).not.toContain(en['media.reconcile.deleteEffect'])
    wrapper.unmount()
  })

  it('reads a clean check as success and keeps the delete button disabled without orphans', async () => {
    const wrapper = await mountWith(both)
    expect(wrapper.find('.ui-badge').exists()).toBe(false)
    button(document.body, en['media.reconcile.check']).click()
    await vi.waitFor(() => expect(wrapper.get('.ui-badge').text()).toBe(en['media.reconcile.pillClean']))
    expect(wrapper.get('.ui-badge').attributes('data-variant')).toBe('success')
    expect(button(document.body, en['media.reconcile.delete']).disabled).toBe(true)
    wrapper.unmount()
  })

  it('reads findings as a warning, lists the files and enables the delete button', async () => {
    const wrapper = await mountWith(both, () => findings)
    button(document.body, en['media.reconcile.check']).click()
    await vi.waitFor(() => expect(wrapper.get('.ui-badge').text()).toBe(en['media.reconcile.pillFindings']))
    expect(wrapper.get('.ui-badge').attributes('data-variant')).toBe('warning')
    expect(wrapper.text()).toContain('media/a.png')
    expect(wrapper.findAll('.reconcile__keys li wbr').length).toBeGreaterThan(0)
    expect(button(document.body, en['media.reconcile.delete']).disabled).toBe(false)
    wrapper.unmount()
  })

  it('confirms before it deletes, then checks again', async () => {
    let deleted = false
    const report = vi.fn(() => (deleted ? clean : findings))
    const remove = vi.fn(() => {
      deleted = true
      return clean
    })
    const wrapper = await mountWith(both, report, remove)
    button(document.body, en['media.reconcile.check']).click()
    await vi.waitFor(() => expect(wrapper.find('.ui-badge').exists()).toBe(true))
    button(document.body, en['media.reconcile.delete']).click()
    await vi.waitFor(() => expect(document.querySelector('.ui-dialog__content')).not.toBeNull())
    expect(remove).not.toHaveBeenCalled()
    expect(document.querySelector('.ui-dialog__content')?.textContent).toContain(
      en['media.reconcile.deleteConfirm_other'].replace('{count}', '2'),
    )
    button(dialog(), en['media.reconcile.deleteConfirmAction'].replace('{count}', '2')).click()
    await vi.waitFor(() => expect(wrapper.get('.ui-badge').text()).toBe(en['media.reconcile.pillClean']))
    await flushPromises()
    expect(remove).toHaveBeenCalledTimes(1)
    expect(report).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })
})
