import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { computed, defineComponent, h, ref } from 'vue'
import type { AdminSchema, MediaItem } from '#kestrel-admin/types/api'
import { en } from '../i18n/en'
import { messageOf, type DisplayText } from '../utils/display-text'
import type { LibraryItem } from '../utils/library'
import { stubClipboard } from './__fixtures__/clipboard'
import { mediaServer, onServer, type MediaServer } from './__fixtures__/media-server'
import { useActionDeps } from './useActionDeps'
import { useMediaDetail } from './useMediaDetail'
import { useMediaOps } from './useMediaOps'
import { useMediaTextSave } from './useMediaTextSave'
import type { ToastAction } from './useToast'

const { schema } = vi.hoisted(() => {
  const schema: AdminSchema = {
    locales: { all: ['de', 'en'], primary: 'de', prefixPrimary: false },
    collections: [],
    features: [],
    capabilities: {},
    mediaTextOrigin: true,
  }
  return { schema }
})

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

async function setup(server: MediaServer) {
  const files = ref<MediaItem[]>([server.item()])
  const selectedItems = computed<LibraryItem[]>(() => files.value.map((file) => ({ type: 'file', file })))
  const success = vi.fn()
  const error = vi.fn<(message: DisplayText, action: ToastAction, timeout?: number) => unknown>()
  let detail!: ReturnType<typeof useMediaDetail>
  let texts!: ReturnType<typeof useMediaTextSave>
  const listed = ref(true)
  const reload = () => {
    files.value = listed.value ? [server.item()] : []
  }
  const wrapper = await mountSuspended(
    defineComponent({
      setup() {
        const ops = useMediaOps()
        const base = useActionDeps()
        const deps = onServer({ ...base, toast: { ...base.toast, success, errorWithAction: error } }, server)
        const refresh = () => {
          reload()
          return Promise.resolve()
        }
        texts = useMediaTextSave({ deps, ops: ops.port, refresh })
        detail = useMediaDetail({
          enabled: true,
          selection: { selectedItems },
          files,
          deps,
          ops: ops.port,
          refresh,
          texts,
          opError: ops.error,
          opErrorTone: ops.errorTone,
          saveFailed: () => 'failed',
        })
        return () => h('div')
      },
    }),
  )
  return { detail, texts, files, listed, reload, success, error, wrapper }
}

const asked = (texts: ReturnType<typeof useMediaTextSave>) =>
  vi.waitFor(() => {
    const question = texts.question.value
    if (question === null) throw new Error('nothing is asked')
    return question
  })

describe('saving the alt text in the detail column after somebody else saved the file', () => {
  it('asks when the same alt text changed meanwhile, stores nothing until then, and stores the chosen version', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    const { detail, texts, success } = await setup(server)
    detail.draft.value = { filename: 'a.jpg', alt: 'Hafen bei Nacht' }
    server.elsewhere({ alt: 'Hafen im Winter' })

    const saving = detail.save()
    const question = await asked(texts)
    expect(question.conflict).toMatchObject({
      kind: 'overlap',
      fields: ['alt'],
      stored: { values: { alt: 'Hafen im Winter' } },
    })
    expect(question.values).toEqual({ alt: 'Hafen bei Nacht' })
    expect(server.item().alt).toBe('Hafen im Winter')
    expect(detail.saving.value).toBe(false)

    question.answer(['alt'])
    await saving
    expect(server.item().alt).toBe('Hafen bei Nacht')
    expect(texts.question.value).toBeNull()
    expect(detail.dirty.value).toBe(false)
    expect(detail.error.value).toBe('')
    expect(success).not.toHaveBeenCalled()
  })

  it('takes over the stored alt text without a write when that version is chosen', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    const { detail, texts } = await setup(server)
    detail.draft.value = { filename: 'a.jpg', alt: 'Hafen bei Nacht' }
    server.elsewhere({ alt: 'Hafen im Winter' })

    const saving = detail.save()
    ;(await asked(texts)).answer([])
    await saving
    expect(server.item().alt).toBe('Hafen im Winter')
    expect(detail.draft.value.alt).toBe('Hafen im Winter')
    expect(detail.dirty.value).toBe(false)
    expect(server.writes()).toHaveLength(1)
  })

  it('keeps the input and asks again on the next save after the question was closed', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    const { detail, texts } = await setup(server)
    detail.draft.value = { filename: 'a.jpg', alt: 'Hafen bei Nacht' }
    server.elsewhere({ alt: 'Hafen im Winter' })

    const saving = detail.save()
    ;(await asked(texts)).answer(null)
    await saving
    expect(detail.dirty.value).toBe(true)
    expect(detail.draft.value.alt).toBe('Hafen bei Nacht')
    expect(detail.error.value).toMatchObject({ message: en['mediaConflict.open'], fix: en['mediaConflict.openFix'] })
    expect(detail.errorTone.value).toBe('warning')

    const again = detail.save()
    ;(await asked(texts)).answer(null)
    await again
    expect(server.item().alt).toBe('Hafen im Winter')
  })

  it('does not hide the collision when the list reloads while the draft is open', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    const { detail, texts, reload } = await setup(server)
    detail.draft.value = { filename: 'a.jpg', alt: 'Hafen bei Nacht' }
    server.elsewhere({ alt: 'Hafen im Winter' })
    reload()

    const saving = detail.save()
    const question = await asked(texts)
    expect(question.conflict).toMatchObject({ kind: 'overlap', fields: ['alt'] })
    question.answer(null)
    await saving
    expect(server.item().alt).toBe('Hafen im Winter')
  })

  it.each([
    ['another text', { title: 'Hafen' }],
    ['the name', { filename: 'hafen.jpg' }],
    ['the folder', { folder: 'reise' }],
    ['the file itself', { size: 4096, path: '/media/a/b.jpg' }],
  ])(
    'stores the alt text without a question when only %s changed meanwhile, and keeps that change',
    async (_what, change) => {
      const server = mediaServer({ de: { alt: 'Hafen' } })
      const { detail, texts } = await setup(server)
      detail.draft.value = { filename: 'a.jpg', alt: 'Hafen bei Nacht' }
      server.elsewhere(change)

      await detail.save()
      expect(texts.question.value).toBeNull()
      expect(server.item()).toMatchObject({ alt: 'Hafen bei Nacht', ...change })
      expect(detail.dirty.value).toBe(false)
    },
  )

  it('says that a change of another text was kept, and nothing when only the file moved', async () => {
    const other = mediaServer({ de: { alt: 'Hafen' }, en: { alt: 'Harbour' } })
    const first = await setup(other)
    first.detail.draft.value = { filename: 'a.jpg', alt: 'Hafen bei Nacht' }
    other.elsewhere({ title: 'Hafen' })
    await first.detail.save()
    expect(first.success).toHaveBeenCalledTimes(1)

    const moved = mediaServer({ de: { alt: 'Hafen' } })
    const second = await setup(moved)
    second.detail.draft.value = { filename: 'a.jpg', alt: 'Hafen bei Nacht' }
    moved.elsewhere({ folder: 'reise' })
    await second.detail.save()
    expect(second.success).not.toHaveBeenCalled()
  })

  it('renames first and sends the alt text with the version the rename left', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    const { detail } = await setup(server)
    detail.draft.value = { filename: 'hafen.jpg', alt: 'Hafen bei Nacht' }

    await detail.save()
    expect(server.writes().map(({ body, expected }) => [Object.keys(body), expected])).toEqual([
      [['filename'], 1],
      [['locale', 'alt'], 2],
    ])
    expect(server.item()).toMatchObject({ filename: 'hafen.jpg', alt: 'Hafen bei Nacht' })
    expect(detail.dirty.value).toBe(false)
  })

  it('asks before it renames when the alt text changed meanwhile, and leaves the name alone after a refusal', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    const { detail, texts } = await setup(server)
    detail.draft.value = { filename: 'hafen.jpg', alt: 'Hafen bei Nacht' }
    server.elsewhere({ alt: 'Hafen im Winter' })

    const saving = detail.save()
    ;(await asked(texts)).answer(null)
    await saving
    expect(server.item()).toMatchObject({ filename: 'a.jpg', alt: 'Hafen im Winter' })

    const again = detail.save()
    ;(await asked(texts)).answer(['alt'])
    await again
    expect(server.item()).toMatchObject({ filename: 'hafen.jpg', alt: 'Hafen bei Nacht' })
  })

  it('needs no version to rename alone', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    const { detail } = await setup(server)
    detail.draft.value = { filename: 'hafen.jpg', alt: 'Hafen' }
    server.elsewhere({ alt: 'Hafen im Winter' })

    await detail.save()
    expect(server.writes()).toEqual([{ method: 'PATCH', body: { filename: 'hafen.jpg' }, expected: undefined }])
    expect(server.item()).toMatchObject({ filename: 'hafen.jpg', alt: 'Hafen im Winter' })
    expect(detail.draft.value).toMatchObject({ filename: 'hafen.jpg', alt: 'Hafen im Winter' })
  })

  it('says that the file was deleted meanwhile, keeps the input and leaves cause and fix next to it', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    const { detail, texts, listed } = await setup(server)
    detail.draft.value = { filename: 'a.jpg', alt: 'Hafen bei Nacht' }
    server.remove()
    listed.value = false

    const saving = detail.save()
    const question = await asked(texts)
    expect(question).toMatchObject({ conflict: { kind: 'gone' }, name: 'a.jpg', locale: 'de' })
    question.answer(null)
    await saving
    expect(detail.file.value?.id).toBe('a')
    expect(detail.gone.value).toBe(true)
    expect(detail.draft.value.alt).toBe('Hafen bei Nacht')
    expect(detail.dirty.value).toBe(true)
    expect(detail.error.value).toMatchObject({ message: en['mediaConflict.gone'], fix: en['mediaConflict.goneFix'] })
    expect(detail.errorTone.value).toBe('warning')

    const sent = server.writes().length
    await detail.save()
    expect(server.writes()).toHaveLength(sent)
    detail.discard()
    expect(detail.gone.value).toBe(false)
    expect(detail.file.value).toBeNull()
  })

  it('treats a file that is gone alike when only its name was changed', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    const { detail, texts, listed } = await setup(server)
    detail.draft.value = { filename: 'hafen.jpg', alt: 'Hafen' }
    server.remove()
    listed.value = false

    const saving = detail.save()
    const question = await asked(texts)
    expect(question).toMatchObject({ conflict: { kind: 'gone' }, name: 'a.jpg' })
    question.answer(null)
    await saving
    expect(detail.gone.value).toBe(true)
    expect(detail.draft.value.filename).toBe('hafen.jpg')
    expect(detail.error.value).toMatchObject({ message: en['mediaConflict.gone'] })
  })

  it('names the file in a message when a new name could not be stored after the view was left', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    const { detail, error, wrapper } = await setup(server)
    detail.draft.value = { filename: 'hafen.jpg', alt: 'Hafen' }
    server.breakDown()
    server.onNextWrite(() => {
      wrapper.unmount()
    })
    await detail.save()
    expect(error).toHaveBeenCalledTimes(1)
    expect(messageOf(error.mock.calls[0]?.[0] ?? '')).toBe(
      `${en['mediaConflict.leftInput'].replace('{name}', 'a.jpg')} ${en['reason.serverError']}`,
    )
    const writeText = vi.fn(() => Promise.resolve())
    stubClipboard(writeText)
    onTestFinished(() => {
      vi.unstubAllGlobals()
    })
    await error.mock.calls[0]?.[1].run()
    expect(writeText).toHaveBeenCalledExactlyOnceWith(`${en['mediaDetail.name']}: hafen.jpg`)
  })

  it('can be edited and saved again once the file is back in the library', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    const { detail, texts, listed, reload } = await setup(server)
    detail.draft.value = { filename: 'a.jpg', alt: 'Hafen bei Nacht' }
    server.remove()
    listed.value = false
    const saving = detail.save()
    ;(await asked(texts)).answer(null)
    await saving

    server.bringBack()
    listed.value = true
    reload()
    expect(detail.gone.value).toBe(false)
    expect(detail.error.value).toBe('')
    expect(detail.draft.value.alt).toBe('Hafen bei Nacht')
    await detail.save()
    expect(server.item().alt).toBe('Hafen bei Nacht')
  })

  it('gives up with cause and fix when the file changes again before each attempt', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    const { detail, texts } = await setup(server)
    detail.draft.value = { filename: 'a.jpg', alt: 'Hafen bei Nacht' }
    const again = () => {
      server.elsewhere({ folder: `f${server.writes().length}` })
      server.onNextWrite(again)
    }
    server.onNextWrite(again)

    await detail.save()
    expect(texts.question.value).toBeNull()
    expect(detail.error.value).toMatchObject({
      message: expect.any(String) as unknown,
      fix: expect.any(String) as unknown,
    })
    expect(server.item().alt).toBe('Hafen')
    expect(detail.dirty.value).toBe(true)
  })
})

describe('the draft of the detail column while the list reloads', () => {
  it('follows a new name of the file that the input leaves alone, without turning it into an input', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    const { detail, reload } = await setup(server)
    detail.draft.value = { filename: 'a.jpg', alt: 'Hafen bei Nacht' }
    server.elsewhere({ filename: 'hafen.jpg' })
    reload()
    expect(detail.draft.value).toMatchObject({ filename: 'hafen.jpg', alt: 'Hafen bei Nacht' })

    await detail.save()
    expect(server.item()).toMatchObject({ filename: 'hafen.jpg', alt: 'Hafen bei Nacht' })
    expect(server.writes().map(({ body }) => Object.keys(body))).toEqual([['locale', 'alt']])
  })

  it('shows the alt text stored meanwhile once the input is discarded', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    const { detail, reload } = await setup(server)
    detail.draft.value = { filename: 'a.jpg', alt: 'Hafen bei Nacht' }
    server.elsewhere({ alt: 'Hafen im Winter' })
    reload()
    detail.discard()
    expect(detail.draft.value.alt).toBe('Hafen im Winter')
    expect(detail.dirty.value).toBe(false)
  })

  it('still notices a collision on a draft that came back with its file from the trash', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    const { detail, texts, files, reload } = await setup(server)
    detail.draft.value = { filename: 'a.jpg', alt: 'Hafen bei Nacht' }
    files.value = []
    detail.forget(['a'])
    server.elsewhere({ alt: 'Hafen im Winter' })
    reload()
    detail.restored(['a'])
    expect(detail.draft.value.alt).toBe('Hafen bei Nacht')

    const saving = detail.save()
    ;(await asked(texts)).answer(null)
    await saving
    expect(server.item().alt).toBe('Hafen im Winter')
  })
})
