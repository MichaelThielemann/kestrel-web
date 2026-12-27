import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { serveSchema } from '../utils/__fixtures__/serve-schema'
import { nextTick } from 'vue'
import { en } from '#kestrel-admin/i18n/en'
import MediaUploadDialog from './MediaUploadDialog.vue'
import { leaveAndStay, tabCloseWarns } from '../utils/__fixtures__/leave-page'
import { replyToQuestion } from '../utils/__fixtures__/answer-question'
import { currentQuestion } from '../composables/useConfirmQuestion'
import { mountOnPage } from '../utils/__fixtures__/mount-on-page'
import UiSelect from './ui/Select.vue'

const MiB = 1024 * 1024

function sized(name: string, size: number): File {
  const file = new File(['x'], name, { type: 'image/jpeg' })
  Object.defineProperty(file, 'size', { value: size })
  return file
}

function dialog(): Element {
  const content = document.body.querySelector('.ui-dialog__content')
  if (!content) throw new Error('expected the upload dialog to render')
  return content
}

function confirmButton(): HTMLButtonElement | undefined {
  return Array.from(dialog().querySelectorAll('button')).find(
    (b) => b.closest('.ui-dialog__footer') && b.classList.contains('ui-button--primary'),
  )
}

async function mountDialog(
  files: File[],
  maxBytes: number | null,
  renamedFolders: { from: string; to: string; merged?: boolean }[] = [],
) {
  const wrapper = await mountSuspended(MediaUploadDialog, {
    props: { open: true, uploads: files.map((file) => ({ file, folder: '' })), folder: '', maxBytes, renamedFolders },
    attachTo: document.body,
  })
  onTestFinished(() => wrapper.unmount())
  await nextTick()
  return wrapper
}

describe('MediaUploadDialog', () => {
  it('lists the folder names that were adjusted, and nothing when none were', async () => {
    await mountDialog([sized('a.jpg', 1024)], null, [
      { from: 'Präsentation 2026', to: 'Praesentation-2026' },
      { from: '日本', to: 'folder' },
    ])

    const hint = dialog().querySelector('.media-upload__renamed')
    expect(hint?.textContent).toContain(en['media.upload.foldersRenamed'])
    expect(Array.from(hint?.querySelectorAll('li') ?? []).map((li) => li.textContent)).toEqual([
      'Präsentation 2026 → Praesentation-2026',
      '日本 → folder',
    ])
  })

  it('marks merged folders and shows the pairs without list bullets', async () => {
    await mountDialog([sized('a.jpg', 1024)], null, [{ from: 'Urlaub Fotos', to: 'Urlaub-Fotos', merged: true }])

    const item = dialog().querySelector('.media-upload__renamed li')
    expect(item?.textContent).toBe(
      en['media.upload.folderRenamedMerged'].replace('{from}', 'Urlaub Fotos').replace('{to}', 'Urlaub-Fotos'),
    )
  })

  it('names the folders merged into an unchanged name without an arrow', async () => {
    await mountDialog([sized('a.jpg', 1024)], null, [
      { from: 'Urlaub Fotos', to: 'Urlaub-Fotos', merged: true },
      { from: 'Urlaub-Fotos', to: 'Urlaub-Fotos', merged: true },
    ])

    const lines = Array.from(dialog().querySelectorAll('.media-upload__renamed li')).map((li) => li.textContent)
    expect(lines).toEqual([
      en['media.upload.folderRenamedMerged'].replace('{from}', 'Urlaub Fotos').replace('{to}', 'Urlaub-Fotos'),
      en['media.upload.folderMergedInto'].replace('{name}', 'Urlaub-Fotos').replace('{others}', 'Urlaub Fotos'),
    ])
  })

  it('shows the first five adjusted names and counts the rest', async () => {
    const many = Array.from({ length: 8 }, (_, i) => ({ from: `Ordner ${i}`, to: `Ordner-${i}` }))
    await mountDialog([sized('a.jpg', 1024)], null, many)

    const lines = Array.from(dialog().querySelectorAll('.media-upload__renamed li')).map((li) => li.textContent)
    expect(lines).toHaveLength(6)
    expect(lines[4]).toBe('Ordner 4 → Ordner-4')
    expect(lines[5]).toBe(en['media.upload.foldersRenamedMore'].replace('{n}', '3'))
  })

  it('shows no folder hint without adjusted names', async () => {
    await mountDialog([sized('a.jpg', 1024)], null)

    expect(dialog().querySelector('.media-upload__renamed')).toBeNull()
  })

  it('marks a file over the limit before the upload starts, with its size and the limit', async () => {
    await mountDialog([sized('huge.jpg', 60 * MiB), sized('small.jpg', 1024)], 20 * MiB)

    const rows = Array.from(dialog().querySelectorAll('.ui-progress-row'))
    expect(rows).toHaveLength(2)
    expect(rows[0]?.textContent).toContain('Too large (60.0 MB, limit 20.0 MB)')
    expect(rows[0]?.textContent).toContain(en['media.upload.skipped'])
    expect(rows[0]?.classList).toContain('ui-progress-row--muted')
    expect(rows[0]?.querySelector('svg[data-icon="minus"]')).toBeTruthy()
    expect(rows[1]?.querySelector('.ui-progress-row__message')).toBeNull()
  })

  it('counts only the files that will be sent on the confirm button', async () => {
    await mountDialog([sized('huge.jpg', 60 * MiB), sized('a.jpg', 1024), sized('b.jpg', 1024)], 20 * MiB)

    expect(confirmButton()?.textContent?.trim()).toBe('Upload 2')
    expect(confirmButton()?.disabled).toBe(false)
  })

  it('describes only the files that will be sent and how many are skipped', async () => {
    await mountDialog([sized('huge.jpg', 60 * MiB), sized('a.jpg', 1024), sized('b.jpg', 1024)], 20 * MiB)

    expect(dialog().querySelector('.ui-dialog__desc')?.textContent).toBe(
      'Uploading 2 files to “All media”. 1 file will be skipped.',
    )
  })

  it('names the count of refused files in the description the dialog is described by', async () => {
    const wrapper = await mountSuspended(MediaUploadDialog, {
      props: {
        open: true,
        uploads: [{ file: sized('a.jpg', 1024), folder: '' }],
        folder: '',
        refusal: { id: 1, names: ['x.pdf', 'y.pdf'], quiet: true },
        types: 'images',
      },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    await nextTick()

    const describedBy = dialog().getAttribute('aria-describedby')
    const described = describedBy ? document.getElementById(describedBy)?.textContent : undefined
    expect(described).toContain(en['media.upload.refusedCount'].replace('{n}', '2'))
  })

  it('names a single refused file in the singular', async () => {
    const wrapper = await mountSuspended(MediaUploadDialog, {
      props: {
        open: true,
        uploads: [{ file: sized('a.jpg', 1024), folder: '' }],
        folder: '',
        refusal: { id: 1, names: ['x.pdf'], quiet: true },
        types: 'images',
      },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    await nextTick()

    expect(dialog().querySelector('.ui-dialog__desc')?.textContent).toBe(
      `${en['media.upload.descOne'].replace('{folder}', en['media.topLevel'])} ${en['media.upload.refusedOne']}`,
    )
  })

  it('describes a single file in the singular and mentions no skip when nothing is skipped', async () => {
    await mountDialog([sized('a.jpg', 1024)], 20 * MiB)

    expect(dialog().querySelector('.ui-dialog__desc')?.textContent).toBe('Uploading 1 file to “All media”.')
  })

  it('names a single file in the singular', async () => {
    await mountDialog([sized('a.jpg', 1024)], null)

    expect(confirmButton()?.textContent?.trim()).toBe(en['media.upload.confirmOne'])
  })

  it('disables the confirm button when every file is too large', async () => {
    await mountDialog([sized('huge.jpg', 60 * MiB)], 20 * MiB)

    expect(confirmButton()?.textContent?.trim()).toBe(en['media.upload.confirmNone'])
    expect(confirmButton()?.disabled).toBe(true)
    expect(dialog().textContent).toContain(en['media.upload.nothingToSend'])
    expect(dialog().textContent).not.toContain('0 files')
  })

  it('skips an image over the pixel limit', async () => {
    const bytes = new Uint8Array(33)
    bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    new DataView(bytes.buffer).setUint32(16, 8000)
    new DataView(bytes.buffer).setUint32(20, 7000)
    const wrapper = await mountSuspended(MediaUploadDialog, {
      props: {
        open: true,
        uploads: [{ file: new File([bytes], 'big.png', { type: 'image/png' }), folder: '' }],
        folder: '',
        maxBytes: null,
        maxPixels: 52_000_000,
      },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    await vi.waitFor(() => expect(dialog().textContent).toContain('Too many pixels'))
    expect(confirmButton()?.textContent?.trim()).toBe(en['media.upload.confirmNone'])
    expect(confirmButton()?.disabled).toBe(true)
  })

  it('marks nothing while the limit is unknown', async () => {
    await mountDialog([sized('huge.jpg', 60 * MiB)], null)

    expect(dialog().querySelector('.ui-progress-row__message')).toBeNull()
    expect(confirmButton()?.textContent?.trim()).toBe(en['media.upload.confirmOne'])
  })
})

describe('MediaUploadDialog, dropped folders that already exist', () => {
  async function mountWith(existingFolders: string[]) {
    const wrapper = await mountSuspended(MediaUploadDialog, {
      props: {
        open: true,
        uploads: [{ file: sized('a.jpg', 1024), folder: 'team/2024' }],
        folder: '',
        maxBytes: null,
        existingFolders,
      },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    await nextTick()
  }
  const lines = () =>
    Array.from(dialog().querySelectorAll('[data-test="upload-existing-folders"] li')).map((li) => li.textContent)

  it('says for each which folder of the library it goes into', async () => {
    await mountWith(['team', 'team/2024'])
    expect(lines()).toEqual([
      en['media.upload.folderExisting'].replace('{name}', 'team').replace('{path}', 'team'),
      en['media.upload.folderExisting'].replace('{name}', '2024').replace('{path}', 'team › 2024'),
    ])
  })

  it('quotes the names and closes the sentence', async () => {
    await mountWith(['team/2024'])
    expect(lines()).toEqual(['“2024” goes into the existing folder “team › 2024”.'])
  })

  it('names only the first five and counts the rest', async () => {
    await mountWith(['a', 'b', 'c', 'd', 'e', 'f', 'g'])
    expect(lines()).toHaveLength(6)
    expect(lines().at(-1)).toBe(en['media.upload.foldersRenamedMore'].replace('{n}', '2'))
  })

  it('says nothing when every dropped folder is new', async () => {
    await mountWith([])
    expect(dialog().querySelector('[data-test="upload-existing-folders"]')).toBeNull()
  })
})

describe('MediaUploadDialog and the origin of the files', () => {
  it('sends no tool once the origin says that people made the files, which hides the field', async () => {
    const wrapper = await mountDialog([sized('a.jpg', 1024)], null)
    await wrapper.findComponent(UiSelect).setValue('ai')
    await vi.waitFor(() => expect(dialog().querySelector('input[type="text"]')).not.toBeNull())
    const tool = dialog().querySelector<HTMLInputElement>('input[type="text"]')!
    tool.value = 'n'.repeat(500)
    tool.dispatchEvent(new Event('input', { bubbles: true }))
    await wrapper.findComponent(UiSelect).setValue('human')
    await nextTick()
    confirmButton()!.click()
    expect(wrapper.emitted('confirm')).toEqual([[{ origin: 'human' }]])
  })

  it('keeps what was typed until it is closed, for an origin that is chosen again', async () => {
    const wrapper = await mountDialog([sized('a.jpg', 1024)], null)
    const typed = () =>
      [...dialog().querySelectorAll<HTMLInputElement>('input[type="text"]')].map((input) => input.value)
    await wrapper.findComponent(UiSelect).setValue('ai')
    await vi.waitFor(() => expect(typed()).toHaveLength(2))
    for (const [at, value] of ['Tool', 'm-1'].entries()) {
      const input = dialog().querySelectorAll<HTMLInputElement>('input[type="text"]')[at]!
      input.value = value
      input.dispatchEvent(new Event('input', { bubbles: true }))
    }
    await wrapper.findComponent(UiSelect).setValue('human')
    await vi.waitFor(() => expect(typed()).toEqual([]))
    await wrapper.findComponent(UiSelect).setValue('mixed')
    await vi.waitFor(() => expect(typed()).toEqual(['Tool', 'm-1']))
    confirmButton()!.click()
    expect(wrapper.emitted('confirm')).toEqual([[{ origin: 'mixed', tool: 'Tool', model: 'm-1' }]])
  })

  it('sends the tool and the model as they were typed, and an empty one not at all', async () => {
    const wrapper = await mountDialog([sized('a.jpg', 1024)], null)
    await wrapper.findComponent(UiSelect).setValue('ai')
    const [tool, model] = dialog().querySelectorAll<HTMLInputElement>('input[type="text"]')
    tool!.value = ' Midjourney '
    tool!.dispatchEvent(new Event('input', { bubbles: true }))
    await nextTick()

    confirmButton()!.click()
    model!.value = 'v7 '
    model!.dispatchEvent(new Event('input', { bubbles: true }))
    await nextTick()
    confirmButton()!.click()

    expect(wrapper.emitted('confirm')).toEqual([
      [{ origin: 'ai', tool: ' Midjourney ' }],
      [{ origin: 'ai', tool: ' Midjourney ', model: 'v7 ' }],
    ])
  })
})

describe('MediaUploadDialog and leaving', () => {
  const cancel = () =>
    Array.from(dialog().querySelectorAll('button')).find((b) => b.textContent?.trim() === en['common.cancel'])!

  it('asks before a navigation drops the chosen files', async () => {
    const wrapper = await mountOnPage(MediaUploadDialog, {
      open: true,
      uploads: [{ file: sized('a.jpg', 1024), folder: '' }],
      folder: '',
      maxBytes: null,
    })
    await vi.waitFor(() => expect(dialog().textContent).toContain('a.jpg'))

    expect(tabCloseWarns()).toBe(true)
    expect((await leaveAndStay(wrapper.vm.$router)).title).toBe(en['ask.input.title'])
  })

  it('cancels without a question while nothing was typed about the files', async () => {
    const wrapper = await mountDialog([sized('a.jpg', 1024)], null)

    cancel().click()
    await nextTick()

    expect(currentQuestion()).toBeNull()
    expect(wrapper.emitted('update:open')).toEqual([[false]])
  })

  it('asks before its own cancel drops what was typed about the files', async () => {
    const wrapper = await mountDialog([sized('a.jpg', 1024)], null)
    await wrapper.findComponent(UiSelect).setValue('ai')
    const tool = dialog().querySelector<HTMLInputElement>('input[type="text"]')!
    tool.value = 'Midjourney'
    tool.dispatchEvent(new Event('input', { bubbles: true }))
    await nextTick()

    cancel().click()

    expect((await replyToQuestion(false)).title).toBe(en['ask.input.title'])
    expect(wrapper.emitted('update:open')).toBeUndefined()
  })

  it('does not ask for the origin where the account may not set it', async () => {
    await serveSchema({ mediaFields: ['id', 'filename', 'folder'] })
    await mountDialog([sized('a.jpg', 1024)], null)

    expect(dialog().textContent).not.toContain(en['mediaViewer.originLabel'])
    expect(confirmButton()?.disabled).toBe(false)
  })
})
