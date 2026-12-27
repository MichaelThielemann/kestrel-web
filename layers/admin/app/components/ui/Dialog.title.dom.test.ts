import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { h } from 'vue'
import Dialog from './Dialog.vue'

async function open(props: Record<string, unknown>) {
  const wrapper = await mountSuspended(
    { render: () => h(Dialog, { open: true, title: '', ...props }) },
    { attachTo: document.body },
  )
  onTestFinished(() => wrapper.unmount())
  await vi.waitFor(() => expect(document.querySelector('.ui-dialog__title')).toBeTruthy())
}

describe('a file name in the title', () => {
  it('offers its own break places, so that none gets a hyphen', async () => {
    await open({ title: 'Delete “roof-garden-summer.png”?', titleFile: 'roof-garden-summer.png' })

    const name = document.querySelector('.ui-dialog__title .ui-dialog__file')
    expect(name?.textContent).toBe('roof-garden-summer.png')
    expect(name?.querySelectorAll('wbr').length).toBeGreaterThan(1)
    expect(document.querySelector('.ui-dialog__title')?.textContent).toBe('Delete “roof-garden-summer.png”?')
  })

  it('shows a title that does not hold the name as it is', async () => {
    await open({ title: 'Delete two files?', titleFile: 'a.png' })

    expect(document.querySelector('.ui-dialog__file')).toBeNull()
    expect(document.querySelector('.ui-dialog__title')?.textContent).toBe('Delete two files?')
  })
})
