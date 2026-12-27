import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import { removalState } from '../utils/media-removal'
import MediaDeleteDialog from './MediaDeleteDialog.vue'

describe('MediaDeleteDialog with one error id for several failed files', () => {
  it('names the id as a line of its own with its copy button, without brackets after the sentence', async () => {
    const failures = ['a', 'b'].map((id) => ({ id, name: `${id}.jpg`, reason: 'no' }))
    const state = removalState('trash', {
      files: 2,
      failures,
      sharedRequestId: 'abc123',
      finished: true,
      outcome: { done: 0, total: 2 },
    })
    const wrapper = await mountSuspended(MediaDeleteDialog, { props: { state: null } })
    onTestFinished(() => wrapper.unmount())
    await wrapper.setProps({ state })

    const line = await vi.waitFor(() => {
      const found = document.body.querySelector('.media-remove__error-id')
      if (!found) throw new Error('no error id line')
      return found
    })
    expect(line.textContent?.trim()).toBe(en['error.idSegment'].replace('{id}', 'abc123'))
    expect(line.querySelector('button')).not.toBeNull()
    expect(document.body.querySelector('.ui-alert')?.textContent).not.toContain('(')
  })
})

describe('MediaDeleteDialog before it deletes', () => {
  const shown = async (props: Record<string, unknown>) => {
    const wrapper = await mountSuspended(MediaDeleteDialog, { props: { state: null } })
    onTestFinished(() => wrapper.unmount())
    await wrapper.setProps(props)
    await vi.waitFor(() => expect(document.body.querySelector('[data-test="remove-confirm"]')).not.toBeNull())
    return wrapper
  }

  it.each([
    ['delete', 'media.deleteHint'],
    ['trash', 'media.remove.trashHintPlural'],
  ] as const)('says what becomes of the files above everything else (%s)', async (mode, hint) => {
    await shown({
      unsaved: true,
      state: removalState(mode, {
        files: 480,
        elsewhere: 455,
        unverified: true,
        deletable: 480,
        deletableFolders: 0,
        entries: [{ id: 'a', name: 'a.jpg', path: null, contentType: 'image/jpeg', refs: [] }],
      }),
    })
    const body = document.body.querySelector('.ui-dialog__body')
    expect(body?.querySelector('.ui-alert')).not.toBeNull()
    const first = body?.querySelector('p, .ui-alert, li')
    expect(first?.textContent).toBe(en[hint])
  })

  it('puts the choice about the contents of the folders right under what becomes of the files, tied to what happens without it', async () => {
    const folderRows = ['a', 'b', 'c'].map((path) => ({ path, files: 4, refs: [], contents: ['1', '2', '3', '4'] }))
    const wrapper = await shown({
      unsaved: true,
      state: removalState('delete', { files: 480, folders: 3, elsewhere: 455, unverified: true, folderRows }),
    })
    const [hint, contents] = Array.from(
      document.body.querySelector('.ui-dialog__body > .ui-dialog__stack')?.children ?? [],
    )
    expect(hint?.textContent).toBe(en['media.deleteHint'])
    const box = contents?.querySelector('input[type="checkbox"]')
    expect(contents?.querySelector('label')?.textContent?.trim()).toBe(
      'Also delete the contents of the 3 folders (12\u00a0files)',
    )
    expect(document.getElementById(box?.getAttribute('aria-describedby') ?? '')?.textContent).toBe(
      'Without the tick, folders that are not empty stay.',
    )

    await wrapper.setProps({ state: removalState('trash', { files: 480, folders: 3, folderRows }) })
    const second = document.body.querySelector('.ui-dialog__body > .ui-dialog__stack')?.children[1]
    expect(second?.textContent).toBe('The contents of the 3 folders go to the trash with them (12\u00a0files).')
    expect(document.body.querySelector('.ui-dialog__body input[type="checkbox"]')).toBeNull()
  })

  it('keeps the button in reach while only folders that are not empty are left, tied to why it does nothing, and lets the tick free it', async () => {
    const wrapper = await shown({
      state: removalState('delete', {
        folders: 1,
        folderRows: [{ path: 'a', files: 9, refs: [], contents: [] }],
        deletable: 0,
        deletableFolders: 1,
      }),
    })
    const confirm = () => document.body.querySelector<HTMLButtonElement>('[data-test="remove-confirm"]')

    expect(confirm()?.getAttribute('aria-disabled')).toBe('true')
    expect(confirm()?.disabled).toBe(false)
    expect(document.getElementById(confirm()?.getAttribute('aria-describedby') ?? '')?.textContent).toBe(
      'Without the tick, the folder stays with its contents.',
    )
    confirm()?.click()
    expect(wrapper.emitted('confirm')).toBeUndefined()

    document.body.querySelector<HTMLInputElement>('.media-remove__recursive input')?.click()
    await vi.waitFor(() => expect(confirm()?.hasAttribute('aria-disabled')).toBe(false))
    expect(confirm()?.hasAttribute('aria-describedby')).toBe(false)
    confirm()?.click()
    expect(wrapper.emitted('confirm')).toEqual([[true]])
  })

  it('lets go of the tick and goes back to Cancel when it asks again, and only then', async () => {
    const folderRows = [{ path: 'a', files: 9, refs: [], contents: [] }]
    const init = { folders: 1, folderRows, deletable: 0, deletableFolders: 1 }
    const wrapper = await shown({ state: removalState('delete', init) })
    const box = () => document.body.querySelector<HTMLInputElement>('.media-remove__recursive input')
    const confirm = () => document.body.querySelector<HTMLButtonElement>('[data-test="remove-confirm"]')
    box()?.click()
    await vi.waitFor(() => expect(confirm()?.hasAttribute('aria-disabled')).toBe(false))
    confirm()?.focus()

    await wrapper.setProps({ state: removalState('delete', { ...init, rechecking: true }) })
    expect(confirm()?.getAttribute('aria-busy')).toBe('true')
    const reading = Array.from(document.body.querySelectorAll('.ui-dialog__body [role]')).filter(
      (node) => node.textContent?.trim() === 'Reading the contents of the folder…',
    )
    expect(reading.map((node) => node.getAttribute('role'))).toEqual(['note', 'status'])
    expect(document.body.querySelector<HTMLButtonElement>('[data-test="remove-cancel"]')?.disabled).toBe(false)
    expect(document.activeElement).toBe(confirm())
    expect(box()?.checked).toBe(true)

    for (const changed of [1, 2]) {
      await wrapper.setProps({ state: removalState('delete', { ...init, changed }) })
      await vi.waitFor(() => expect(box()?.checked).toBe(false))
      await vi.waitFor(() =>
        expect(document.activeElement).toBe(document.body.querySelector('[data-test="remove-cancel"]')),
      )
      box()?.click()
      await vi.waitFor(() => expect(box()?.checked).toBe(true))
    }
  })

  it('brings a failure into view when it appears', async () => {
    const into: string[] = []
    const original = HTMLElement.prototype.scrollIntoView
    onTestFinished(() => {
      HTMLElement.prototype.scrollIntoView = original
    })
    HTMLElement.prototype.scrollIntoView = function scrolled(this: HTMLElement) {
      into.push(this.textContent ?? '')
    }
    const state = removalState('delete', { files: 480, deletable: 480, deletableFolders: 0 })
    const wrapper = await shown({ state })
    await wrapper.setProps({ error: 'Not possible.' })
    await vi.waitFor(() => expect(into.some((text) => text.includes('Not possible.'))).toBe(true))
  })
})

describe('MediaDeleteDialog while the use of the files is checked', () => {
  it('keeps the delete disabled until the check is over', async () => {
    const wrapper = await mountSuspended(MediaDeleteDialog, { props: { state: null } })
    onTestFinished(() => wrapper.unmount())
    await wrapper.setProps({ state: removalState('delete', { files: 1, checking: true }) })
    const confirm = () => document.body.querySelector<HTMLButtonElement>('[data-test="remove-confirm"]')
    await vi.waitFor(() => expect(confirm()).not.toBeNull())

    expect(confirm()?.disabled).toBe(true)
    expect(document.body.textContent).toContain(en['media.remove.checking'])
    await wrapper.setProps({ state: removalState('delete', { files: 1 }) })
    expect(confirm()?.disabled).toBe(false)
  })
})
