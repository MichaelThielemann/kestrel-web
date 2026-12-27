import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { en } from '../i18n/en'
import { messageOf, type DisplayText } from '../utils/display-text'
import type { MediaMetaFields } from '../utils/media-meta'
import { metaOf } from '../utils/media-meta'
import { stubClipboard } from './__fixtures__/clipboard'
import { mediaServer, onServer, type MediaServer } from './__fixtures__/media-server'
import { useActionDeps } from './useActionDeps'
import { useMediaOps } from './useMediaOps'
import { useMediaTextSave } from './useMediaTextSave'
import type { ToastAction } from './useToast'
import { useMediaViewerState } from './useMediaViewerState'

vi.mock('./useMediaSettle', () => ({ useMediaSettle: () => {} }))

async function setup(server: MediaServer) {
  const success = vi.fn()
  const error = vi.fn<(message: DisplayText, action: ToastAction, timeout?: number) => unknown>()
  const refresh = vi.fn(() => Promise.resolve())
  let state!: ReturnType<typeof useMediaViewerState>
  let texts!: ReturnType<typeof useMediaTextSave>
  const wrapper = await mountSuspended(
    defineComponent({
      setup() {
        const ops = useMediaOps()
        const base = useActionDeps()
        const deps = onServer({ ...base, toast: { ...base.toast, success, errorWithAction: error } }, server)
        texts = useMediaTextSave({ deps, ops: ops.port, refresh })
        state = useMediaViewerState({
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
  state.openViewer(server.item())
  return { state, texts, success, error, refresh, wrapper }
}

const asked = (texts: ReturnType<typeof useMediaTextSave>) =>
  vi.waitFor(() => {
    const question = texts.question.value
    if (question === null) throw new Error('nothing is asked')
    return question
  })

const input = (read: ReturnType<MediaServer['item']>, fields: MediaMetaFields, locale = 'de') => ({
  locale,
  fields,
  base: metaOf(read),
})

describe('saving the texts in the file dialog after somebody else saved the file', () => {
  it('asks only for the text both changed, keeps the other input, and stores the choice', async () => {
    const server = mediaServer({ de: { alt: 'Hafen', title: 'Alt' } })
    const { state, texts, success } = await setup(server)
    const meta = input(server.item(), { alt: 'Hafen bei Nacht', title: 'Neu' })
    server.elsewhere({ alt: 'Hafen im Winter', description: 'Aus dem Archiv' })

    const saving = state.onSaveViewer({ meta })
    const question = await asked(texts)
    expect(question.conflict).toMatchObject({ kind: 'overlap', fields: ['alt'], keep: { title: 'Neu' } })
    expect(state.viewerBusy.value).toBe(false)
    expect(state.viewerOpen.value).toBe(true)

    question.answer([])
    await saving
    expect(server.item()).toMatchObject({ alt: 'Hafen im Winter', title: 'Neu', description: 'Aus dem Archiv' })
    expect(server.writes().at(-1)?.body).toEqual({ locale: 'de', title: 'Neu' })
    expect(state.viewerOpen.value).toBe(false)
    expect(success).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['another text', 'de', { title: 'Von anderer Seite' }],
    ['the same text in another language', 'en', { alt: 'Harbour in winter' }],
    ['the name', 'de', { filename: 'hafen.jpg' }],
    ['the folder', 'de', { folder: 'reise' }],
  ])(
    'stores the text without a question when only %s changed meanwhile, and keeps that change',
    async (_what, locale, change) => {
      const server = mediaServer({ de: { alt: 'Hafen' }, en: { alt: 'Harbour' } })
      const { state, texts } = await setup(server)
      const meta = input(server.item(), { alt: 'Hafen bei Nacht' })
      server.elsewhere({ locale, ...change })

      await state.onSaveViewer({ meta })
      expect(texts.question.value).toBeNull()
      expect(server.item().alt).toBe('Hafen bei Nacht')
      expect(server.item(locale)).toMatchObject(change)
      expect(state.viewerOpen.value).toBe(false)
    },
  )

  it('stores the origin of the file first and sends the texts with the version that left', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    const { state } = await setup(server)

    await state.onSaveViewer({ provenance: { origin: 'ai' }, meta: input(server.item(), { alt: 'Hafen bei Nacht' }) })
    expect(server.writes().map(({ body, expected }) => [Object.keys(body), expected])).toEqual([
      [['provenance'], 1],
      [['locale', 'alt'], 2],
    ])
    expect(server.item().alt).toBe('Hafen bei Nacht')
  })

  it('does not hide a collision behind its own first write', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    const { state, texts } = await setup(server)
    const meta = input(server.item(), { alt: 'Hafen bei Nacht' })
    server.elsewhere({ alt: 'Hafen im Winter' })

    const saving = state.onSaveViewer({ provenance: { origin: 'ai' }, meta })
    ;(await asked(texts)).answer(null)
    await saving
    expect(server.item()).toMatchObject({ alt: 'Hafen im Winter', provenance: { origin: 'human' } })
    expect(state.viewerOpen.value).toBe(true)
    expect(state.viewerError.value).toMatchObject({
      message: en['mediaConflict.open'],
      fix: en['mediaConflict.openFix'],
    })
    expect(state.viewerErrorTone.value).toBe('warning')
    expect(state.viewerGone.value).toBe(false)
  })

  it('needs no version for the origin of the file alone', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    const { state } = await setup(server)
    server.elsewhere({ alt: 'Hafen im Winter' })
    await state.onSaveViewer({ provenance: { origin: 'ai' } })
    expect(server.writes()).toEqual([{ method: 'PATCH', body: { provenance: { origin: 'ai' } }, expected: undefined }])
  })

  it('sends the origin of a text taken from a suggestion only with that text', async () => {
    const server = mediaServer({ de: { alt: null, title: null } })
    const { state, texts } = await setup(server)
    const origin = { kind: 'ai' as const, tool: 'Tool', model: 'm-1' }
    const meta = {
      ...input(server.item(), { alt: 'Hafen bei Nacht', title: 'Hafen' }),
      origins: { alt: origin, title: origin },
    }
    server.elsewhere({ alt: 'Hafen im Winter' })

    const saving = state.onSaveViewer({ meta })
    ;(await asked(texts)).answer([])
    await saving
    expect(server.writes().at(-1)?.body).toEqual({ locale: 'de', title: 'Hafen', textOrigin: { title: origin } })
  })

  it('says that the file was deleted meanwhile, reloads the library and leaves the dialog open with the input', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    const { state, texts, refresh } = await setup(server)
    const meta = input(server.item(), { alt: 'Hafen bei Nacht' })
    server.remove()

    const saving = state.onSaveViewer({ meta })
    const question = await asked(texts)
    expect(question.conflict).toEqual({ kind: 'gone' })
    question.answer(null)
    await saving
    expect(refresh).toHaveBeenCalled()
    expect(state.viewerOpen.value).toBe(true)
    expect(state.viewerError.value).toMatchObject({
      message: en['mediaConflict.gone'],
      fix: en['mediaConflict.goneFix'],
    })
    expect(state.viewerErrorTone.value).toBe('warning')
    expect(state.viewerGone.value).toBe(true)

    state.openViewer({ ...server.item(), id: 'b' })
    expect(state.viewerGone.value).toBe(false)
    expect(state.viewerErrorTone.value).toBeNull()
  })

  it('treats a file that is gone alike when only its origin was changed', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    const { state, texts } = await setup(server)
    server.remove()

    const saving = state.onSaveViewer({ provenance: { origin: 'ai' } })
    const question = await asked(texts)
    expect(question).toMatchObject({ conflict: { kind: 'gone' }, name: 'a.jpg' })
    question.answer(null)
    await saving
    expect(state.viewerGone.value).toBe(true)
    expect(state.viewerOpen.value).toBe(true)
    expect(state.viewerError.value).toMatchObject({ message: en['mediaConflict.gone'] })
  })

  it('names the file in a message when a new origin could not be stored after the view was left', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    const { state, error, wrapper } = await setup(server)
    server.breakDown()
    server.onNextWrite(() => {
      wrapper.unmount()
    })
    await state.onSaveViewer({ provenance: { origin: 'ai', tool: 'Bildwerk' } })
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
    expect(writeText).toHaveBeenCalledExactlyOnceWith(
      `${en['mediaViewer.originLabel']}: ${en['media.provenance.ai']}\n${en['mediaViewer.tool']}: Bildwerk`,
    )
  })

  it('shows a failure of the server as an error', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    const { state } = await setup(server)
    server.breakDown()
    await state.onSaveViewer({ meta: input(server.item(), { alt: 'Hafen bei Nacht' }) })
    expect(state.viewerError.value).not.toBe('')
    expect(state.viewerErrorTone.value).toBeNull()
    expect(state.viewerGone.value).toBe(false)
  })
})
