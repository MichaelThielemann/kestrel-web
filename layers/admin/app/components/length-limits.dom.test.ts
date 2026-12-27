import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { readBody } from 'h3'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { nextTick, type Component } from 'vue'
import { LENGTH_LIMITS } from '@michaelthielemann/kestrel-contracts/helpers/length-limits'
import type { AdminSchema, MediaItem, User } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import { useSchema } from '../composables/useSchema'
import LoginEnrollmentCode from './LoginEnrollmentCode.vue'
import LoginSecondFactor from './LoginSecondFactor.vue'
import LoginSecondFactorSetup from './LoginSecondFactorSetup.vue'
import MediaDetail from './MediaDetail.vue'
import MediaNewFolderDialog from './MediaNewFolderDialog.vue'
import MediaRenameDialog from './MediaRenameDialog.vue'
import MediaUploadDialog from './MediaUploadDialog.vue'
import MediaViewer from './MediaViewer.vue'
import UiSelect from './ui/Select.vue'
import UserEditDialog from './UserEditDialog.vue'
import UserNewDialog from './UserNewDialog.vue'

const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: [],
  capabilities: {
    createUser: { method: 'POST', path: '/users' },
    updateUser: { method: 'PATCH', path: '/users/:id' },
    listAssignableRoles: { method: 'GET', path: '/users/roles' },
  },
}
const user: User = { id: 'u1', username: 'bob', roles: ['editor'], active: true, createdAt: 0, _changeable: true }

function file(over: Partial<MediaItem> = {}): MediaItem {
  return {
    id: 'f1',
    filename: 'f1.pdf',
    folder: '',
    contentType: 'application/pdf',
    size: 1024,
    path: '/media/f1/f1.pdf',
    available: true,
    createdAt: 1,
    updatedAt: 1,
    provenance: { origin: 'ai', tool: 'Tool', model: 'm-1' },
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
    ...over,
  }
}

const unregister: (() => void)[] = []
let sent: Record<string, unknown>[] = []

beforeEach(async () => {
  sent = []
  const answer = async (event: Parameters<typeof readBody>[0]) => {
    sent.push(await readBody(event))
    return { ...user }
  }
  unregister.push(
    registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }),
    registerEndpoint('/api/users/roles', { method: 'GET', handler: () => ({ roles: ['editor'] }) }),
    registerEndpoint('/api/users', { method: 'POST', handler: answer }),
    registerEndpoint('/api/users/u1', { method: 'PATCH', handler: answer }),
  )
  await useSchema().load()
})

afterEach(() => {
  unregister.splice(0).forEach((stop) => stop())
  useSchema().clear()
})

const inputs = () => [
  ...document.body.querySelectorAll<HTMLInputElement>('input:not([type="checkbox"]):not([type="hidden"])'),
]
const sendButton = () =>
  document.body.querySelector<HTMLButtonElement>(
    '.ui-dialog__footer :is(.ui-button--primary, .ui-save-button__button), [data-test="media-detail-save"], form [type="submit"]',
  )
const fieldOf = (input: Element) => input.closest('.ui-field')!
const primary = () =>
  [...document.body.querySelectorAll<HTMLButtonElement>('.ui-dialog__footer .ui-button--primary')].at(-1)

async function type(input: HTMLInputElement, value: string) {
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
  await nextTick()
}

async function mount(component: Component, props: Record<string, unknown>) {
  const wrapper = await mountSuspended(component, { props, attachTo: document.body })
  onTestFinished(() => wrapper.unmount())
  await nextTick()
  return wrapper
}

interface Case {
  name: string
  open: () => Promise<{ emitted: (name: string) => unknown[][] | undefined }>
  input?: () => HTMLInputElement
  submit: () => unknown
  sends: (wrapper: { emitted: (name: string) => unknown[][] | undefined }) => number
  text: 'username' | 'folder' | 'fileName' | 'tool' | 'model' | 'code'
  limit: number
  value: (length: number) => string
  counts?: boolean
  stores?: number
  fix?: 'tooLong.folderInPlace.fix'
}

const submitForm = () =>
  document.body.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
const letters = (length: number) => 'n'.repeat(length)
const emits =
  (name: string): Case['sends'] =>
  (wrapper) =>
    wrapper.emitted(name)?.length ?? 0
const folder = 'p'.repeat(900)

const cases: Case[] = [
  {
    name: 'the user name of a new account',
    text: 'username',
    limit: LENGTH_LIMITS.accountName,
    value: letters,
    submit: submitForm,
    sends: () => sent.length,
    open: async () => {
      const wrapper = await mount(UserNewDialog, { open: true })
      await vi.waitFor(() => expect(inputs()).toHaveLength(3))
      for (const secret of inputs().slice(1)) await type(secret, 'long-enough-phrase')
      return wrapper
    },
  },
  {
    name: 'the user name of an account',
    text: 'username',
    limit: LENGTH_LIMITS.accountName,
    value: letters,
    submit: submitForm,
    sends: () => sent.length,
    open: () => mount(UserEditDialog, { user }),
  },
  {
    name: 'a new folder, counted with the folders above it',
    text: 'folder',
    limit: LENGTH_LIMITS.mediaFolder,
    value: (length) => letters(length - folder.length - 1),
    submit: () => primary()?.click(),
    sends: emits('create'),
    open: () => mount(MediaNewFolderDialog, { open: true, parent: folder }),
  },
  {
    name: 'a renamed folder, counted with the folders above it',
    text: 'folder',
    limit: LENGTH_LIMITS.mediaFolder,
    value: (length) => letters(length - folder.length - 1),
    submit: () => primary()?.click(),
    sends: emits('rename'),
    fix: 'tooLong.folderInPlace.fix',
    open: () => mount(MediaRenameDialog, { open: true, name: 'old', kind: 'folder', parent: folder }),
  },
  {
    name: 'a new folder at the top, where there is none higher up',
    text: 'folder',
    limit: LENGTH_LIMITS.mediaFolder,
    value: letters,
    submit: () => primary()?.click(),
    sends: emits('create'),
    fix: 'tooLong.folderInPlace.fix',
    open: () => mount(MediaNewFolderDialog, { open: true, parent: '' }),
  },
  {
    name: 'a renamed file',
    text: 'fileName',
    limit: LENGTH_LIMITS.fileName,
    value: (length) => `${letters(length - 4)}.pdf`,
    submit: () => primary()?.click(),
    sends: emits('rename'),
    stores: 200,
    open: () => mount(MediaRenameDialog, { open: true, name: 'old.pdf', kind: 'file' }),
  },
  {
    name: 'the name of a file in its details',
    text: 'fileName',
    limit: LENGTH_LIMITS.fileName,
    value: (length) => `${letters(length - 4)}.pdf`,
    submit: submitForm,
    sends: emits('save'),
    stores: 200,
    open: () => mountDetail(),
  },
  {
    name: 'the tool of an upload',
    text: 'tool',
    limit: LENGTH_LIMITS.aiTool,
    value: letters,
    submit: () => primary()?.click(),
    sends: emits('confirm'),
    input: () => inputs()[0]!,
    open: () => mountUpload(),
  },
  {
    name: 'the model of an upload',
    text: 'model',
    limit: LENGTH_LIMITS.aiTool,
    value: letters,
    submit: () => primary()?.click(),
    sends: emits('confirm'),
    input: () => inputs()[1]!,
    open: () => mountUpload(),
  },
  {
    name: 'the tool of a file',
    text: 'tool',
    limit: LENGTH_LIMITS.aiTool,
    value: letters,
    submit: clickSave,
    sends: emits('save'),
    input: () => provenance()[0]!,
    open: () => mount(MediaViewer, { open: true, file: file(), canSave: true, canDelete: false }),
  },
  {
    name: 'the model of a file',
    text: 'model',
    limit: LENGTH_LIMITS.aiTool,
    value: letters,
    submit: clickSave,
    sends: emits('save'),
    input: () => provenance()[1]!,
    open: () => mount(MediaViewer, { open: true, file: file(), canSave: true, canDelete: false }),
  },
  {
    name: 'the code of a sign-in',
    text: 'code',
    limit: LENGTH_LIMITS.oneTimeCode,
    value: letters,
    submit: submitForm,
    sends: emits('submit'),
    counts: false,
    open: () => mount(LoginSecondFactor, { busy: false, error: null }),
  },
  {
    name: 'the code of a set-up',
    text: 'code',
    limit: LENGTH_LIMITS.oneTimeCode,
    value: letters,
    submit: submitForm,
    sends: emits('submit'),
    counts: false,
    open: () =>
      mount(LoginSecondFactorSetup, {
        setup: { secret: 'JBSWY3DPEHPK3PXP', uri: 'otpauth://totp/a?secret=JBSWY3DPEHPK3PXP' },
        busy: false,
        error: null,
      }),
  },
  {
    name: 'the enrollment code',
    text: 'code',
    limit: LENGTH_LIMITS.oneTimeCode,
    value: letters,
    submit: submitForm,
    sends: emits('submit'),
    counts: false,
    open: () => mount(LoginEnrollmentCode, { busy: false, error: null }),
  },
]

function provenance() {
  return [...document.body.querySelectorAll<HTMLInputElement>('.media-viewer__provenance input')]
}
function clickSave() {
  document.body.querySelector<HTMLButtonElement>('.ui-dialog__footer .ui-save-button__button')?.click()
}

async function mountDetail() {
  const item = file()
  const wrapper = await mountSuspended(MediaDetail, {
    props: {
      file: item,
      draft: { filename: item.filename, alt: '' },
      dirty: true,
      canSave: true,
      canDelete: false,
      'onUpdate:draft': (draft: { filename: string; alt: string }) => wrapper.setProps({ draft }),
    },
    attachTo: document.body,
  })
  onTestFinished(() => wrapper.unmount())
  return wrapper
}

async function mountUpload() {
  const wrapper = await mount(MediaUploadDialog, {
    open: true,
    uploads: [{ file: new File(['x'], 'a.pdf'), folder: '' }],
    folder: '',
    maxBytes: null,
  })
  await wrapper.findComponent(UiSelect).setValue('ai')
  await vi.waitFor(() => expect(inputs()).toHaveLength(2))
  return wrapper
}

describe('a field with a length limit', () => {
  it.each(cases)(
    'takes $name at the limit',
    async ({ open, input, submit, sends, value, limit, counts, stores = limit }) => {
      const wrapper = await open()
      const field = (input ?? (() => inputs()[0]!))()
      await type(field, value(limit))
      expect(fieldOf(field).querySelector('.ui-field__error')).toBeNull()
      if (counts !== false)
        expect(fieldOf(field).querySelector('.ui-field__counter')?.textContent?.trim()).toBe(`${limit} / ${stores}`)
      submit()
      await vi.waitFor(() => expect(sends(wrapper)).toBe(1))
    },
  )

  it.each(cases)(
    'refuses $name one character over it, at the field, with the text as it was typed',
    async ({ open, input, submit, sends, value, limit, text, fix }) => {
      const wrapper = await open()
      const field = (input ?? (() => inputs()[0]!))()
      await type(field, value(limit + 1))
      const error = fieldOf(field).querySelector('.ui-field__error')
      expect(error?.textContent).toContain(en[`tooLong.${text}`].replace('{max}', String(limit)))
      expect(error?.textContent).toContain(en[fix ?? `tooLong.${text}.fix`])
      expect(field.getAttribute('aria-invalid')).toBe('true')
      expect(fieldOf(field).querySelector('.ui-field__counter')?.textContent?.trim()).toBe(`${limit + 1} / ${limit}`)
      expect(fieldOf(field).querySelector('.ui-field__counter--warning')).not.toBeNull()
      field.blur()
      submit()
      await new Promise((resolve) => setTimeout(resolve, 60))
      expect(sends(wrapper)).toBe(0)
      expect(field.value).toBe(value(limit + 1))
      expect(document.activeElement).toBe(field)
    },
  )

  it.each(cases)('leaves the button for $name usable over the limit', async ({ open, input, value, limit }) => {
    await open()
    await type((input ?? (() => inputs()[0]!))(), value(limit + 1))
    expect(sendButton()?.disabled).toBe(false)
  })

  it('keeps a stored name that is over the limit until somebody changes it', async () => {
    const stored = { ...user, username: letters(LENGTH_LIMITS.accountName + 5) }
    await mount(UserEditDialog, { user: stored })
    const [name] = inputs()
    expect(fieldOf(name!).querySelector('.ui-field__error')).toBeNull()
    await type(name!, `${stored.username}n`)
    expect(fieldOf(name!).querySelector('.ui-field__error')).not.toBeNull()
  })

  it('counts a user name in the form it is stored in', async () => {
    await mount(UserEditDialog, { user })
    const [name] = inputs()
    await type(name!, `  ${letters(LENGTH_LIMITS.accountName)}  `)
    expect(fieldOf(name!).querySelector('.ui-field__error')).toBeNull()
    expect(fieldOf(name!).querySelector('.ui-field__counter')?.textContent?.trim()).toBe('200 / 200')
  })
})
