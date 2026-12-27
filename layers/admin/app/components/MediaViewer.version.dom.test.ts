import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, nextTick } from 'vue'
import type { AdminSchema } from '#kestrel-admin/types/api'
import { en } from '../i18n/en'
import type { MediaViewerSave } from '../utils/media-meta'
import { holdSystemManager } from '../utils/reason-text'
import { mediaServer } from '../composables/__fixtures__/media-server'
import MediaViewer from './MediaViewer.vue'

const { schema, current } = vi.hoisted(() => {
  const schema: AdminSchema = {
    locales: { all: ['de', 'en'], primary: 'de', prefixPrimary: false },
    collections: [],
    features: [],
    capabilities: {},
    mediaTextOrigin: true,
  }
  const current: { api: (route: unknown, options?: object) => Promise<unknown> } = { api: () => Promise.resolve(null) }
  return { schema, current }
})

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))
mockNuxtImport('useAdminApi', () => () => (route: unknown, options?: object) => current.api(route, options))
mockNuxtImport('useCapabilities', () => () => ({
  has: (name: string) => ['getMedia', 'replaceMedia', 'setMediaFraming'].includes(name),
  route: (name: string) => ({ method: name === 'getMedia' ? 'GET' : 'PATCH', path: '/media' }),
  verbRoute: () => ({ method: 'GET', path: '/' }),
  can: () => false,
}))

const field = (name: string) => document.body.querySelector<HTMLInputElement>(`#media-viewer-${name}`)

function type(name: string, text: string) {
  const input = field(name)
  if (!input) throw new Error(`no input ${name}`)
  input.value = text
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

describe('the version the file dialog sends with its texts', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('is the one the texts were read with, also after the file was replaced or changed in the list meanwhile', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    current.api = server.api
    const wrapper = await mountSuspended(MediaViewer, {
      props: { open: true, file: server.item(), canSave: true, canDelete: false },
      attachTo: document.body,
    })
    type('alt', 'Hafen bei Nacht')
    server.elsewhere({ alt: 'Hafen im Winter' })
    await wrapper.setProps({ file: server.item() })
    expect(field('alt')?.value).toBe('Hafen bei Nacht')

    document.body.querySelector<HTMLButtonElement>('.ui-dialog__footer .ui-button:last-child')?.click()
    await nextTick()
    const [sent] = wrapper.emitted<[MediaViewerSave]>('save')?.at(-1) ?? []
    expect(sent?.meta).toMatchObject({
      locale: 'de',
      fields: { alt: 'Hafen bei Nacht' },
      base: { alt: 'Hafen', updatedAt: 1 },
    })
    wrapper.unmount()
  })

  it('is the one of the language read last', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' }, en: { alt: 'Harbour' } })
    current.api = server.api
    const wrapper = await mountSuspended(MediaViewer, {
      props: { open: true, file: server.item(), canSave: true, canDelete: false },
      attachTo: document.body,
    })
    server.elsewhere({ folder: 'reise' })
    ;[...document.body.querySelectorAll<HTMLButtonElement>('.media-viewer__meta-head button')]
      .find((button) => button.textContent?.trim() === 'EN')
      ?.click()
    await vi.waitFor(() => expect(field('alt')?.value).toBe('Harbour'))
    type('alt', 'Harbour at night')
    await nextTick()
    document.body.querySelector<HTMLButtonElement>('.ui-dialog__footer .ui-button:last-child')?.click()
    await nextTick()
    const [sent] = wrapper.emitted<[MediaViewerSave]>('save')?.at(-1) ?? []
    expect(sent?.meta).toMatchObject({
      locale: 'en',
      fields: { alt: 'Harbour at night' },
      base: { alt: 'Harbour', updatedAt: 2 },
    })
    wrapper.unmount()
  })
})

const NAMES = ['alt', 'title', 'description']
const access = (el: HTMLInputElement | null) =>
  el === null ? 'missing' : el.disabled ? 'disabled' : el.readOnly ? 'readonly' : 'open'
const originFields = () => [...document.body.querySelectorAll<HTMLInputElement>('.media-viewer__provenance input')]
const footer = (label: string) =>
  [...document.body.querySelectorAll<HTMLButtonElement>('.ui-dialog__footer button')].find(
    (el) => el.textContent?.trim() === label,
  )

describe('the file dialog of a file that is gone', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('keeps the input readable and copyable, offers nothing that needs the file, and says once why', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    current.api = server.api
    const wrapper = await mountSuspended(MediaViewer, {
      props: { open: true, file: server.item(), canSave: true, canDelete: true },
      attachTo: document.body,
    })
    type('alt', 'Hafen bei Nacht')
    const [tool] = originFields()
    if (!tool) throw new Error('no field for the tool')
    tool.value = 'Testwerkzeug'
    tool.dispatchEvent(new Event('input', { bubbles: true }))
    await wrapper.setProps({
      fileGone: true,
      error: { message: en['mediaConflict.gone'], fix: en['mediaConflict.goneFix'] },
      errorTone: 'warning',
    })

    expect([...NAMES.map(field), ...originFields()].map(access)).toEqual(Array(5).fill('readonly'))
    expect([field('alt')?.value, tool.value]).toEqual(['Hafen bei Nacht', 'Testwerkzeug'])
    expect([...document.body.querySelectorAll<HTMLInputElement>('[data-unsaved]')].map((input) => input.value)).toEqual(
      ['Hafen bei Nacht', 'Testwerkzeug'],
    )
    expect(document.body.querySelector('[data-test="viewer-replace"], [data-test="viewer-crop"]')).toBeNull()
    expect(
      [...document.body.querySelectorAll<HTMLButtonElement>('.media-viewer__meta-head button')].map(
        (button) => button.disabled,
      ),
    ).toEqual([true, true])
    expect(footer(en['common.save'])).toBeUndefined()
    expect(footer(en['common.delete'])?.disabled).toBe(true)
    footer(en['common.delete'])?.click()
    expect(wrapper.emitted('delete')).toBeUndefined()
    const alerts = [...document.body.querySelectorAll('.ui-alert')].filter((alert) =>
      alert.textContent?.includes(en['mediaConflict.gone']),
    )
    expect(alerts).toHaveLength(1)
    expect(alerts[0]?.classList.contains('ui-alert--warning')).toBe(true)
    expect(document.body.textContent).toContain(en['mediaConflict.goneFix'])
    wrapper.unmount()
  })
})

describe('the tone of a refused save in the file dialog', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it.each([
    ['warning' as const, 'ui-alert--warning'],
    [null, 'ui-alert--error'],
  ])('with %s is %s', async (errorTone, tone) => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    current.api = server.api
    const wrapper = await mountSuspended(MediaViewer, {
      props: { open: true, file: server.item(), canSave: true, canDelete: true, error: 'Not saved.', errorTone },
      attachTo: document.body,
    })
    expect(
      [...document.body.querySelectorAll('.ui-alert')]
        .find((alert) => alert.textContent?.includes('Not saved.'))
        ?.classList.contains(tone),
    ).toBe(true)
    wrapper.unmount()
  })
})

describe('the file dialog for an account that may not read when the file was saved', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    schema.mediaFields = ['id', 'filename', 'provenance', 'alt', 'title', 'description']
  })
  afterEach(() => {
    holdSystemManager(false)
    delete schema.mediaFields
  })

  async function open(canSave = true) {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    const item = server.item()
    current.api = () => Promise.resolve(item)
    return await mountSuspended(MediaViewer, {
      props: { open: true, file: item, canSave, canDelete: true },
      attachTo: document.body,
    })
  }
  const reason = () => document.getElementById(field('alt')?.getAttribute('aria-describedby') ?? '')?.textContent ?? ''

  it('locks the texts beforehand, says why at the fields and leaves the origin open', async () => {
    const wrapper = await open()
    expect(NAMES.map((name) => access(field(name)))).toEqual(['readonly', 'readonly', 'readonly'])
    expect(new Set(NAMES.map((name) => field(name)?.getAttribute('aria-describedby'))).size).toBe(1)
    expect(reason()).toContain(en['mediaConflict.versionUnknown'])
    expect(reason()).toContain(en['mediaConflict.versionUnknownFix'])
    expect(document.body.textContent).not.toContain('updatedAt')
    expect(originFields().map(access)).toEqual(['open', 'open'])
    wrapper.unmount()
  })

  it('names the key of the field to who manages the system, and says nothing to an account that may not edit at all', async () => {
    holdSystemManager(true)
    const managing = await open()
    expect(reason()).toContain(en['mediaConflict.versionUnknownFixManager'])
    managing.unmount()
    document.body.innerHTML = ''
    const viewing = await open(false)
    expect(document.body.textContent).not.toContain(en['mediaConflict.versionUnknown'])
    viewing.unmount()
  })
})
