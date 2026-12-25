import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import WorkingCopyLoadDialog from './WorkingCopyLoadDialog.vue'

const button = (test: string) => document.querySelector<HTMLButtonElement>(`[data-test="${test}"]`)

describe('WorkingCopyLoadDialog', () => {
  it('asks like every replacement of unsaved changes: keep editing first, the loss in red', async () => {
    const wrapper = await mountSuspended(WorkingCopyLoadDialog, { props: { open: true }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())

    await vi.waitFor(() => expect(document.activeElement).toBe(button('working-copy-load-cancel')))
    expect(button('working-copy-load-cancel')?.textContent?.trim()).toBe(en['ask.changes.keep'])
    expect(button('working-copy-load-confirm')?.className).toContain('ui-button--danger-primary')
  })
})
