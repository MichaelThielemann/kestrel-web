import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished } from 'vitest'
import { nextTick } from 'vue'
import { en } from '#kestrel-admin/i18n/en'
import MediaRenameDialog from './MediaRenameDialog.vue'

function dialog(): Element {
  const content = document.body.querySelector('.ui-dialog__content')
  if (!content) throw new Error('expected the rename dialog to render')
  return content
}

describe('MediaRenameDialog', () => {
  it('shows a taken name as a warning and any other failure as an error', async () => {
    const wrapper = await mountSuspended(MediaRenameDialog, {
      props: { open: true, name: 'a.png', error: 'taken', tone: 'warning' },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    await nextTick()
    expect(dialog().querySelector('.ui-alert--warning')?.textContent).toContain('taken')
    await wrapper.setProps({ tone: null })
    expect(dialog().querySelector('.ui-alert--error')?.textContent).toContain('taken')
  })

  it('sets the technical line of a failure apart from its sentence', async () => {
    const error = {
      message: 'Renaming failed. Try again later.',
      technical: [{ text: 'step media.rename' }, { text: 'error ID a1b2', errorId: 'a1b2' }],
    }
    const wrapper = await mountSuspended(MediaRenameDialog, {
      props: { open: true, name: 'a.png', error },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    await nextTick()
    const alert = dialog().querySelector('.ui-alert--error')
    expect(alert?.querySelector('.ui-message-lines__message')?.textContent).toBe('Renaming failed. Try again later.')
    expect(
      [...(alert?.querySelectorAll('.ui-message-lines__part') ?? [])].map((part) =>
        part.textContent?.replaceAll('\u00a0', ' '),
      ),
    ).toEqual(['step media.rename', '· error ID a1b2'])
  })

  it('asks to clear the failure when the name is edited', async () => {
    const wrapper = await mountSuspended(MediaRenameDialog, {
      props: { open: true, name: 'a.png', error: 'taken', tone: 'warning' },
      attachTo: document.body,
    })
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

describe('the name a rename stores', () => {
  async function type(name: string, value: string, kind: 'file' | 'folder' = 'file') {
    const wrapper = await mountSuspended(MediaRenameDialog, {
      props: { open: true, name, kind },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    await nextTick()
    const input = dialog().querySelector('input')
    if (!input) throw new Error('expected the name input')
    input.value = value
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await nextTick()
    return { wrapper, input, note: () => dialog().querySelector('.ui-note-line--info')?.textContent ?? null }
  }

  it('stands in the field once it is left, with what was changed, and not while typing', async () => {
    const { input, note } = await type('a.jpg', ' Mein Foto.jpg')
    expect([input.value, note()]).toEqual([' Mein Foto.jpg', null])
    input.dispatchEvent(new Event('change', { bubbles: true }))
    await nextTick()
    expect([input.value, note()]).toEqual([
      'Mein-Foto.jpg',
      `${en['corrections.edgeWhiteSpace']} ${en['corrections.fileNameForm']}`,
    ])
  })

  it('is sent on Enter with what was changed for the message of the closed dialog', async () => {
    const { wrapper, input } = await type('a.jpg', 'Mein Foto.jpg')
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await nextTick()
    expect(wrapper.emitted('rename')).toEqual([['Mein-Foto.jpg', en['corrections.fileNameForm']]])
  })

  it('is sent without a word about it once the field has shown the correction', async () => {
    const { wrapper, input, note } = await type('a.jpg', 'Mein Foto.jpg')
    input.dispatchEvent(new Event('change', { bubbles: true }))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(note()).toBe(en['corrections.fileNameForm'])
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await nextTick()
    expect(wrapper.emitted('rename')).toEqual([['Mein-Foto.jpg', undefined]])
  })

  it('stays as it is for a file nobody renamed, also one no rename stores', async () => {
    const { input, note } = await type('alt name.jpg', 'alt name.jpg')
    input.dispatchEvent(new Event('change', { bubbles: true }))
    await nextTick()
    expect([input.value, note()]).toEqual(['alt name.jpg', null])
  })

  it('is cut to the length a rename stores, which the counter and the note both name', async () => {
    const { input, note } = await type('a.jpg', `${'n'.repeat(220)}.jpg`)
    const counter = () => dialog().querySelector('.ui-field__counter')?.textContent?.trim()
    expect(counter()).toBe('224 / 200')
    input.dispatchEvent(new Event('change', { bubbles: true }))
    await nextTick()
    expect([input.value.length, counter(), note()]).toEqual([
      200,
      '200 / 200',
      'Name shortened because it was too long.',
    ])
  })

  it('names the slashes a folder loses', async () => {
    const { input, note } = await type('photos', ' boats ', 'folder')
    input.dispatchEvent(new Event('change', { bubbles: true }))
    await nextTick()
    expect([input.value, note()]).toEqual(['boats', en['corrections.edgeWhiteSpace']])
  })
})
