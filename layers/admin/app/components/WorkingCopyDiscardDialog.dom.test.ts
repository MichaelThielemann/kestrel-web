import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import WorkingCopyDiscardDialog from './WorkingCopyDiscardDialog.vue'

async function open(props: { busy?: boolean; dirty?: boolean } = {}) {
  const wrapper = await mountSuspended(WorkingCopyDiscardDialog, {
    props: { open: true, busy: false, dirty: false, ...props },
    attachTo: document.body,
  })
  onTestFinished(() => wrapper.unmount())
  await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).not.toBeNull())
  return wrapper
}

describe('WorkingCopyDiscardDialog', () => {
  it('asks before the copy is deleted, saying that the published version stays', async () => {
    await open()
    const dialog = document.querySelector('[role="dialog"]')!
    expect(dialog.textContent).toContain(en['workingCopy.discardTitle'])
    expect(dialog.textContent).toContain(en['workingCopy.discardBody'])
    expect(dialog.textContent).not.toContain(en['workingCopy.discardDirty'])
  })

  it('warns that unsaved edits in the form are lost too', async () => {
    await open({ dirty: true })
    expect(document.querySelector('[role="dialog"]')!.textContent).toContain(en['workingCopy.discardDirty'])
  })

  it('discards only on the confirming button and leaves the copy on cancel', async () => {
    const wrapper = await open()
    document.querySelector<HTMLElement>('[data-test="working-copy-discard-cancel"]')!.click()
    expect(wrapper.emitted('cancel')).toHaveLength(1)
    expect(wrapper.emitted('confirm')).toBeUndefined()
    document.querySelector<HTMLElement>('[data-test="working-copy-discard-confirm"]')!.click()
    expect(wrapper.emitted('confirm')).toHaveLength(1)
  })
})
