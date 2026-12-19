import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished } from 'vitest'
import { nextTick } from 'vue'
import MediaRenameDialog from './MediaRenameDialog.vue'

function dialog(): Element {
  const content = document.body.querySelector('.ui-dialog__content')
  if (!content) throw new Error('expected the rename dialog to render')
  return content
}

describe('MediaRenameDialog', () => {
  it('shows a taken name as a warning and any other failure as an error', async () => {
    const wrapper = await mountSuspended(MediaRenameDialog, { props: { open: true, name: 'a.png', error: 'taken', tone: 'warning' }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await nextTick()
    expect(dialog().querySelector('.ui-alert--warning')?.textContent).toContain('taken')
    await wrapper.setProps({ tone: null })
    expect(dialog().querySelector('.ui-alert--error')?.textContent).toContain('taken')
  })

  it('sets the technical line of a failure apart from its sentence', async () => {
    const error = { message: 'Renaming failed. Try again later.', technical: [{ text: 'step media.rename' }, { text: 'error ID a1b2', errorId: 'a1b2' }] }
    const wrapper = await mountSuspended(MediaRenameDialog, { props: { open: true, name: 'a.png', error }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await nextTick()
    const alert = dialog().querySelector('.ui-alert--error')
    expect(alert?.querySelector('.ui-message-lines__message')?.textContent).toBe('Renaming failed. Try again later.')
    expect([...alert?.querySelectorAll('.ui-message-lines__part') ?? []].map((part) => part.textContent?.replaceAll('\u00a0', ' '))).toEqual(['step media.rename', '· error ID a1b2'])
  })

  it('asks to clear the failure when the name is edited', async () => {
    const wrapper = await mountSuspended(MediaRenameDialog, { props: { open: true, name: 'a.png', error: 'taken', tone: 'warning' }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await nextTick()
    const input = dialog().querySelector('input')
    if (!input) throw new Error('expected the name input')
    input.value = 'b.png'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await nextTick()
    expect(wrapper.emitted('edit-name')).toHaveLength(1)
  })
})
