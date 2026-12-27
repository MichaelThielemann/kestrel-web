import { mountSuspended } from '@nuxt/test-utils/runtime'
import { beforeEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import type { MediaItem } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import { serveSchema } from '../utils/__fixtures__/serve-schema'
import MediaViewer from './MediaViewer.vue'

const file: MediaItem = {
  id: 'f1',
  filename: 'report.pdf',
  folder: '',
  contentType: 'application/pdf',
  size: 1024,
  path: '/media/f1/report.pdf',
  available: true,
  createdAt: Date.now(),
  updatedAt: Date.now(),
  provenance: { origin: 'human' },
  textOrigin: { alt: null, description: null, title: null },
  width: null,
  height: null,
  alt: null,
  title: null,
  description: null,
  variantCounts: { done: 0, pending: 0, error: 0, failed: 0 },
  focus: null,
  framing: { focus: null, crops: {}, width: null, height: null, ratios: [] },
  variants: [],
}

describe('MediaViewer layout', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('keeps the footer outside the scrolling body, in a fixed dialog footer', async () => {
    const wrapper = await mountSuspended(MediaViewer, {
      props: { open: true, file, canSave: true, canDelete: true },
      attachTo: document.body,
    })

    const body = document.body.querySelector('.ui-dialog__body')
    const footer = document.body.querySelector('.ui-dialog__footer')
    const preview = document.body.querySelector('.media-viewer__preview')
    const details = document.body.querySelector('.media-viewer__details')
    expect(body).toBeTruthy()
    expect(footer).toBeTruthy()
    expect(preview).toBeTruthy()
    expect(details).toBeTruthy()

    expect(body?.contains(footer)).toBe(false)
    expect(body?.contains(preview)).toBe(true)
    expect(body?.contains(details)).toBe(true)
    expect(details?.getAttribute('tabindex')).toBe('0')
    expect(details?.hasAttribute('aria-label')).toBe(true)

    wrapper.unmount()
  })

  it('renders a danger delete action alongside close and save', async () => {
    const wrapper = await mountSuspended(MediaViewer, {
      props: { open: true, file, canSave: true, canDelete: true },
      attachTo: document.body,
    })

    const footer = document.body.querySelector('.ui-dialog__footer')
    const deleteButton = footer?.querySelector('.media-viewer__delete')
    expect(deleteButton).toBeTruthy()
    expect(deleteButton?.classList.contains('ui-button--danger')).toBe(true)
    const footerLabels = Array.from(footer?.querySelectorAll('button') ?? []).map((b) => b.textContent?.trim())
    expect(footerLabels).toContain(en['editorStatus.word.saved'])

    wrapper.unmount()
  })

  it('shows only the texts and facts an account sees, and no origin it may not set', async () => {
    await serveSchema({ mediaFields: ['id', 'filename', 'title'] })
    const wrapper = await mountSuspended(MediaViewer, {
      props: { open: true, file, canSave: true, canDelete: true },
      attachTo: document.body,
    })
    const labels = [...document.body.querySelectorAll('.media-viewer__details label')].map((label) =>
      label.textContent?.trim(),
    )
    expect(labels).toContain(en['mediaViewer.titleLabel'])
    for (const hidden of [en['mediaViewer.alt'], en['mediaViewer.descriptionLabel'], en['mediaViewer.originLabel']])
      expect(labels).not.toContain(hidden)
    expect([...document.body.querySelectorAll('.media-viewer__info dt')].map((term) => term.textContent)).not.toContain(
      en['mediaViewer.uploaded'],
    )
    wrapper.unmount()
  })

  it('names the delete action as the lists of entries do', async () => {
    const wrapper = await mountSuspended(MediaViewer, {
      props: { open: true, file, canSave: true, canDelete: true },
      attachTo: document.body,
    })
    expect(document.body.querySelector('.media-viewer__delete')?.textContent?.trim()).toBe(en['common.delete'])
    wrapper.unmount()
  })

  it('saves the alternative text with Enter, not with Shift+Enter nor while composing', async () => {
    const image = { ...file, filename: 'photo.jpg', contentType: 'image/jpeg', path: '/media/f1/photo.jpg' }
    const wrapper = await mountSuspended(MediaViewer, {
      props: { open: true, file: image, canSave: true, canDelete: true },
      attachTo: document.body,
    })
    const alt = document.body.querySelector<HTMLTextAreaElement>('#media-viewer-alt')
    if (!alt) throw new Error('no alternative text field')
    alt.value = 'A boat'
    alt.dispatchEvent(new Event('input'))
    await nextTick()
    const press = (init: KeyboardEventInit) =>
      alt.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...init }))

    expect(press({ shiftKey: true })).toBe(true)
    expect(press({ isComposing: true })).toBe(true)
    expect(wrapper.emitted('save')).toBeUndefined()
    expect(press({})).toBe(false)
    expect(wrapper.emitted('save')).toHaveLength(1)

    wrapper.unmount()
  })

  it('says that the alternative text of an image is missing in the base language, where nothing is to translate', async () => {
    const image = { ...file, filename: 'photo.jpg', contentType: 'image/jpeg', path: '/media/f1/photo.jpg' }
    const wrapper = await mountSuspended(MediaViewer, {
      props: { open: true, file: image, canSave: true, canDelete: true },
      attachTo: document.body,
    })

    const alt = document.body.querySelector<HTMLTextAreaElement>('#media-viewer-alt')
    expect(alt?.tagName).toBe('TEXTAREA')
    expect(alt?.placeholder).toBe('')
    expect(document.body.querySelector('.media-viewer__meta')?.textContent).toContain(en['media.altMissing'])
    expect(document.body.querySelector<HTMLInputElement>('#media-viewer-title')?.placeholder).toBe('')

    wrapper.unmount()
  })

  it('hides delete and save without their capabilities', async () => {
    const wrapper = await mountSuspended(MediaViewer, {
      props: { open: true, file, canSave: false, canDelete: false },
      attachTo: document.body,
    })

    const footer = document.body.querySelector('.ui-dialog__footer')
    expect(footer?.querySelector('.media-viewer__delete')).toBeNull()
    const footerLabels = Array.from(footer?.querySelectorAll('button') ?? []).map((b) => b.textContent?.trim())
    expect(footerLabels).not.toContain(en['common.save'])

    wrapper.unmount()
  })

  function metaFields(): (HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement)[] {
    const meta = document.body.querySelector('.media-viewer__meta')
    const provenance = document.body.querySelector('.media-viewer__provenance')
    return [
      ...(meta?.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea') ?? []),
      ...(provenance?.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select') ?? []),
    ]
  }

  it('disables every metadata input for a role without the save capability', async () => {
    const wrapper = await mountSuspended(MediaViewer, {
      props: { open: true, file, canSave: false, canDelete: false },
      attachTo: document.body,
    })

    const fields = metaFields()
    expect(fields.length).toBeGreaterThan(0)
    expect(fields.every((el) => el.disabled)).toBe(true)

    wrapper.unmount()
  })

  it('keeps the metadata inputs enabled with the save capability', async () => {
    const wrapper = await mountSuspended(MediaViewer, {
      props: { open: true, file, canSave: true, canDelete: false },
      attachTo: document.body,
    })

    const fields = metaFields()
    expect(fields.length).toBeGreaterThan(0)
    expect(fields.some((el) => el.disabled)).toBe(false)

    wrapper.unmount()
  })

  it('previews an image from its path with its version, with no URL built from the id', async () => {
    const image: MediaItem = { ...file, contentType: 'image/jpeg', filename: 'photo.jpg', path: '/media/f1/photo.jpg' }
    const wrapper = await mountSuspended(MediaViewer, {
      props: { open: true, file: image, canSave: true, canDelete: true },
      attachTo: document.body,
    })

    const img = document.body.querySelector<HTMLImageElement>('.media-viewer__preview img')
    expect(img?.getAttribute('src')).toBe(`/media/f1/photo.jpg?v=${image.updatedAt}`)

    wrapper.unmount()
  })
})

describe('MediaViewer dimensions', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('shows the oriented dimensions of a rotated photo', async () => {
    const rotated: MediaItem = {
      ...file,
      filename: 'rotated.jpg',
      contentType: 'image/jpeg',
      width: 1200,
      height: 1600,
      framing: { focus: null, crops: {}, width: 1600, height: 1200, ratios: [] },
    }
    const wrapper = await mountSuspended(MediaViewer, {
      props: { open: true, file: rotated, canSave: false, canDelete: false },
      attachTo: document.body,
    })

    const info = document.body.querySelector('.media-viewer__info')?.textContent ?? ''
    expect(info).toContain('1600\u00a0×\u00a01200')
    expect(info).not.toContain('1200\u00a0×\u00a01600')
    wrapper.unmount()
  })
})

describe('MediaViewer type', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  const rowOf = (label: string) =>
    Array.from(document.body.querySelectorAll('.media-viewer__info > div'))
      .find((row) => row.querySelector('dt')?.textContent === label)
      ?.querySelector('dd')
  const open = (over: Partial<MediaItem>) =>
    mountSuspended(MediaViewer, {
      props: { open: true, file: { ...file, ...over }, canSave: true, canDelete: true },
      attachTo: document.body,
    })

  it('shows the extension as the type, without a media type anywhere, and in the preview link', async () => {
    const wrapper = await open({
      filename: 'bericht.docx',
      contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      path: '/media/f1/bericht.docx',
    })

    expect(rowOf(en['media.colType'])?.textContent).toBe('DOCX')
    expect(rowOf(en['media.colType'])?.hasAttribute('title')).toBe(false)
    expect(document.body.querySelector('.media-viewer__ext')?.textContent).toBe('DOCX')
    expect(document.body.innerHTML).not.toContain('openxmlformats')

    wrapper.unmount()
  })

  it('names the type of a name without an extension, or says File', async () => {
    const pdf = await open({ filename: 'protokoll', path: '/media/f1/protokoll' })
    expect(rowOf(en['media.colType'])?.textContent).toBe('PDF')
    pdf.unmount()

    const bytes = await open({ filename: 'daten', contentType: 'application/octet-stream', path: '/media/f1/daten' })
    expect(rowOf(en['media.colType'])?.textContent).toBe(en['media.typeFile'])
    expect(document.body.innerHTML).not.toContain('octet-stream')
    bytes.unmount()
  })

  it('gives the preview link a name that says what it does and that it opens a new tab', async () => {
    const wrapper = await open({})

    const link = document.body.querySelector('.media-viewer__ext')
    expect(link?.getAttribute('aria-label')).toBe(
      en['mediaViewer.openPreview'].replace('{type}', 'PDF').replace('{name}', 'report.pdf'),
    )
    expect(link?.getAttribute('aria-label')?.startsWith(link.textContent)).toBe(true)
    expect(link?.getAttribute('target')).toBe('_blank')

    wrapper.unmount()
  })

  it('shows the folder as a path, and the top level in words', async () => {
    const nested = await open({ folder: 'brand/2026' })
    expect(rowOf(en['mediaViewer.folder'])?.textContent).toBe('brand › 2026')
    nested.unmount()

    const top = await open({ folder: '' })
    expect(rowOf(en['mediaViewer.folder'])?.textContent).toBe(en['media.topLevel'])
    top.unmount()
  })
})

describe('MediaViewer preview and hints', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('marks the preview link of a non-image file as opening a new tab with the kit icon', async () => {
    const wrapper = await mountSuspended(MediaViewer, {
      props: { open: true, file, canSave: true, canDelete: false },
      attachTo: document.body,
    })

    const link = document.body.querySelector('a.media-viewer__ext')
    expect(link?.getAttribute('target')).toBe('_blank')
    expect(link?.querySelector('svg')).toBeTruthy()
    expect(link?.getAttribute('aria-label')).toContain('report.pdf')

    wrapper.unmount()
  })

  it('shows the alt text hint for an image only', async () => {
    const pdf = await mountSuspended(MediaViewer, {
      props: { open: true, file, canSave: true, canDelete: false },
      attachTo: document.body,
    })
    expect(document.body.textContent).not.toContain(en['mediaViewer.altHint'])
    pdf.unmount()

    const image = { ...file, filename: 'photo.png', contentType: 'image/png', path: '/media/f1/photo.png' }
    const wrapper = await mountSuspended(MediaViewer, {
      props: { open: true, file: image, canSave: true, canDelete: false },
      attachTo: document.body,
    })
    expect(document.body.textContent).toContain(en['mediaViewer.altHint'])
    wrapper.unmount()
  })

  it('lets a vector preview fill the preview area', async () => {
    const svg = { ...file, filename: 'icon', contentType: 'image/svg+xml', path: '/media/f1/icon' }
    const wrapper = await mountSuspended(MediaViewer, {
      props: { open: true, file: svg, canSave: true, canDelete: false },
      attachTo: document.body,
    })
    expect(
      document.body.querySelector('.media-viewer__preview img')?.classList.contains('media-viewer__img--vector'),
    ).toBe(true)
    wrapper.unmount()
  })
})
