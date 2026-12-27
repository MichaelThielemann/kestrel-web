import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { useRouter } from '#imports'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import { en } from '#kestrel-admin/i18n/en'
import type { RefreshPort } from '../actions/types'
import { fixOf, linesOf, messageOf, technicalOf, type DisplayText } from '../utils/display-text'
import { holdSystemManager } from '../utils/reason-text'
import { metaOf } from '../utils/media-meta'
import { stubClipboard } from './__fixtures__/clipboard'
import { mediaServer, onServer, type MediaServer } from './__fixtures__/media-server'
import { useActionDeps } from './useActionDeps'
import { useMediaOps } from './useMediaOps'
import { useToast, type ToastAction } from './useToast'
import { useMediaTextSave, type MediaWrite } from './useMediaTextSave'

const { locales } = vi.hoisted(() => ({ locales: { value: ['de', 'en'] } }))
mockNuxtImport('useContentLocales', () => () => ({ locales: ref(locales.value), primary: ref('de') }))

async function setup(server: MediaServer, refresh: RefreshPort = () => Promise.resolve()) {
  const said = () => vi.fn<(message: DisplayText, timeout?: number) => unknown>()
  const offered = () => vi.fn<(message: DisplayText, action: ToastAction, timeout?: number) => unknown>()
  const toast = {
    success: said(),
    error: said(),
    warning: said(),
    info: said(),
    warningWithAction: offered(),
    errorWithAction: offered(),
  }
  let texts!: ReturnType<typeof useMediaTextSave>
  let ops!: ReturnType<typeof useMediaOps>
  const wrapper = await mountSuspended(
    defineComponent({
      setup() {
        ops = useMediaOps()
        texts = useMediaTextSave({ deps: onServer({ ...useActionDeps(), toast }, server), ops: ops.port, refresh })
        return () => h('div')
      },
    }),
  )
  return { texts, ops, toast, wrapper }
}

const file = { id: 'a', name: 'harbour.jpg', locale: 'de' }
const parts = (text: DisplayText | null | undefined) => (text ? { message: messageOf(text), fix: fixOf(text) } : null)
const asked = (texts: ReturnType<typeof useMediaTextSave>) =>
  vi.waitFor(() => {
    const question = texts.question.value
    if (question === null) throw new Error('nothing is asked')
    return question
  })

describe('saving texts of a file for the version they were read with', () => {
  afterEach(() => {
    holdSystemManager(false)
  })

  it('sends nothing when the version is unknown and says why, with the fix, and names the key of the field only to who manages the system', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    const { texts, ops } = await setup(server)
    const first = vi.fn()
    const save = () =>
      texts.save({
        ...file,
        fields: { alt: 'Hafen bei Nacht' },
        base: { ...metaOf(server.item()), updatedAt: null },
        first: { input: { filename: 'neu.jpg' }, send: first },
      })
    expect(await save()).toEqual({ kind: 'failed' })
    expect(first).not.toHaveBeenCalled()
    expect(server.calls).toEqual([])
    expect(parts(ops.error.value)).toEqual({
      message: en['mediaConflict.versionUnknown'],
      fix: en['mediaConflict.versionUnknownFix'],
    })
    expect(ops.errorTone.value).toBe('warning')
    expect(en['mediaConflict.versionUnknown'] + en['mediaConflict.versionUnknownFix']).not.toContain('updatedAt')

    holdSystemManager(true)
    await save()
    expect(parts(ops.error.value)).toEqual({
      message: en['mediaConflict.versionUnknown'],
      fix: en['mediaConflict.versionUnknownFixManager'],
    })
    expect(en['mediaConflict.versionUnknownFixManager']).toContain('updatedAt')
  })

  it('stores a text typed on both sides alike without a second write', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    const { texts } = await setup(server)
    const base = metaOf(server.item())
    server.elsewhere({ alt: 'Hafen bei Nacht' })
    const outcome = await texts.save({ ...file, fields: { alt: 'Hafen bei Nacht' }, base })
    expect(outcome).toMatchObject({ kind: 'saved', item: { alt: 'Hafen bei Nacht', updatedAt: 2 } })
    expect(server.writes()).toHaveLength(1)
  })

  it('asks again when the text changes once more while the first question is open', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    const { texts } = await setup(server)
    const base = metaOf(server.item())
    server.elsewhere({ alt: 'Hafen im Winter' })
    const saving = texts.save({ ...file, fields: { alt: 'Hafen bei Nacht' }, base })
    await vi.waitFor(() => expect(texts.question.value).not.toBeNull())
    server.elsewhere({ alt: 'Hafen im Sommer' })
    texts.question.value?.answer(['alt'])
    await vi.waitFor(() =>
      expect(texts.question.value?.conflict).toMatchObject({ stored: { values: { alt: 'Hafen im Sommer' } } }),
    )
    expect(server.item().alt).toBe('Hafen im Sommer')
    texts.question.value?.answer(['alt'])
    expect(await saving).toMatchObject({ kind: 'saved' })
    expect(server.item().alt).toBe('Hafen bei Nacht')
  })

  it('treats a removed text like any other change of it', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    const { texts } = await setup(server)
    const base = metaOf(server.item())
    server.elsewhere({ alt: 'Hafen im Winter' })
    const saving = texts.save({ ...file, fields: { alt: null }, base })
    await vi.waitFor(() => expect(texts.question.value?.conflict).toMatchObject({ kind: 'overlap', fields: ['alt'] }))
    texts.question.value?.answer(['alt'])
    await saving
    expect(server.item().alt).toBeNull()
  })

  it('says that nothing is saved yet once the question is closed without an answer', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    const { texts, ops } = await setup(server)
    const base = metaOf(server.item())
    server.elsewhere({ alt: 'Hafen im Winter' })
    const saving = texts.save({ ...file, fields: { alt: 'Hafen bei Nacht' }, base })
    ;(await asked(texts)).answer(null)
    expect(await saving).toEqual({ kind: 'failed' })
    expect(parts(ops.error.value)).toEqual({ message: en['mediaConflict.open'], fix: en['mediaConflict.openFix'] })
    expect(ops.errorTone.value).toBe('warning')
  })

  it('shows a refusal the person can settle as a warning and a failure of the server as an error', async () => {
    const deleted = mediaServer({ de: { alt: 'Hafen' } })
    const first = await setup(deleted)
    const base = metaOf(deleted.item())
    deleted.remove()
    const saving = first.texts.save({ ...file, fields: { alt: 'Hafen bei Nacht' }, base })
    ;(await asked(first.texts)).answer(null)
    expect(await saving).toEqual({ kind: 'gone' })
    expect(parts(first.ops.error.value)).toEqual({
      message: en['mediaConflict.gone'],
      fix: en['mediaConflict.goneFix'],
    })
    expect(first.ops.errorTone.value).toBe('warning')

    const busy = mediaServer({ de: { alt: 'Hafen' } })
    const second = await setup(busy)
    const again = () => {
      busy.elsewhere({ folder: `f${busy.writes().length}` })
      busy.onNextWrite(again)
    }
    busy.onNextWrite(again)
    expect(await second.texts.save({ ...file, fields: { alt: 'Hafen bei Nacht' }, base: metaOf(busy.item()) })).toEqual(
      { kind: 'failed' },
    )
    expect(parts(second.ops.error.value)).toEqual({
      message: en['mediaConflict.busy'],
      fix: en['mediaConflict.busyFix'],
    })
    expect(second.ops.errorTone.value).toBe('warning')

    const broken = mediaServer({ de: { alt: 'Hafen' } })
    const third = await setup(broken)
    broken.breakDown()
    expect(
      await third.texts.save({ ...file, fields: { alt: 'Hafen bei Nacht' }, base: metaOf(broken.item()) }),
    ).toEqual({ kind: 'failed' })
    expect(third.ops.error.value).not.toBeNull()
    expect(third.ops.errorTone.value).toBeNull()
  })
})

describe('saving texts of a file while the library cannot be read again', () => {
  const offline = () => vi.fn(() => Promise.reject(new Error('offline')))

  it('counts the texts as saved and reports the reload apart', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    const refresh = offline()
    const { texts, toast, ops } = await setup(server, refresh)
    const base = metaOf(server.item())
    const outcome = await texts.save({ ...file, fields: { alt: 'Hafen bei Nacht' }, base })
    expect(outcome).toMatchObject({ kind: 'saved', item: { alt: 'Hafen bei Nacht' } })
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(ops.error.value).toBeNull()
    expect(toast.error).toHaveBeenCalledTimes(1)
    expect(parts(toast.error.mock.calls[0]?.[0])?.message).toContain(en['media.loadError'])
  })

  it('goes on after another write of the same save', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    const { texts } = await setup(server, offline())
    const first = vi.fn<MediaWrite['send']>(async (_version, reload) => {
      server.elsewhere({ filename: 'neu.jpg' })
      await reload?.()
      return { ok: true as const, result: server.item() }
    })
    expect(
      await texts.save({
        ...file,
        fields: { alt: 'Hafen bei Nacht' },
        base: metaOf(server.item()),
        first: { input: { filename: 'neu.jpg' }, send: first },
      }),
    ).toMatchObject({ kind: 'saved' })
    expect(server.item()).toMatchObject({ filename: 'neu.jpg', alt: 'Hafen bei Nacht' })
  })

  it('keeps the outcome and the message of a deleted file, of a closed question and of a choice that needs no write', async () => {
    const deleted = mediaServer({ de: { alt: 'Hafen' } })
    const first = await setup(deleted, offline())
    const base = metaOf(deleted.item())
    deleted.remove()
    const removing = first.texts.save({ ...file, fields: { alt: 'Hafen bei Nacht' }, base })
    ;(await asked(first.texts)).answer(null)
    expect(await removing).toEqual({ kind: 'gone' })
    expect(parts(first.ops.error.value)?.message).toBe(en['mediaConflict.gone'])

    const changed = mediaServer({ de: { alt: 'Hafen' } })
    const second = await setup(changed, offline())
    const save = () => second.texts.save({ ...file, fields: { alt: 'Hafen bei Nacht' }, base })
    changed.elsewhere({ alt: 'Hafen im Winter' })
    const closing = save()
    ;(await asked(second.texts)).answer(null)
    expect(await closing).toEqual({ kind: 'failed' })
    expect(parts(second.ops.error.value)?.message).toBe(en['mediaConflict.open'])

    const taking = save()
    ;(await asked(second.texts)).answer([])
    expect(await taking).toMatchObject({ kind: 'saved', item: { alt: 'Hafen im Winter' } })
  })
})

describe('questions about more than one file', () => {
  it('are asked one after the other, each names its file and language, and every save ends', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' }, en: { alt: 'Harbour' } })
    const { texts } = await setup(server)
    const german = metaOf(server.item('de'))
    const english = metaOf(server.item('en'))
    server.elsewhere({ alt: 'Hafen im Winter' })
    server.elsewhere({ locale: 'en', alt: 'Harbour in winter' })

    const first = texts.save({
      id: 'a',
      name: 'first.jpg',
      locale: 'de',
      fields: { alt: 'Hafen bei Nacht' },
      base: german,
    })
    const asking = await asked(texts)
    const second = texts.save({
      id: 'a',
      name: 'second.jpg',
      locale: 'en',
      fields: { alt: 'Harbour at night' },
      base: english,
    })
    await vi.waitFor(() => expect(server.calls.filter((call) => call.method === 'GET')).toHaveLength(2))
    await Promise.resolve()
    expect(texts.question.value).toBe(asking)
    expect(asking).toMatchObject({ name: 'first.jpg', locale: 'de' })

    asking.answer(null)
    expect(await first).toEqual({ kind: 'failed' })
    const next = await asked(texts)
    expect(next).toMatchObject({ name: 'second.jpg', locale: 'en' })
    expect(next.id).not.toBe(asking.id)
    asking.answer(null)
    expect(texts.question.value).toBe(next)
    next.answer(['alt'])
    expect(await second).toMatchObject({ kind: 'saved' })
    expect(texts.question.value).toBeNull()
    expect(server.item('en').alt).toBe('Harbour at night')
  })
})

describe('a save whose view is gone', () => {
  const named = (key: 'mediaConflict.left' | 'mediaConflict.leftGone') => en[key].replace('{name}', 'harbour.jpg')

  it('ends every open and waiting question and names the files whose texts were not saved', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    const { texts, toast, wrapper } = await setup(server)
    const base = metaOf(server.item())
    server.elsewhere({ alt: 'Hafen im Winter' })
    const save = () => texts.save({ ...file, fields: { alt: 'Hafen bei Nacht' }, base })
    const both = [save(), save()]
    await asked(texts)
    await vi.waitFor(() => expect(server.calls.filter((call) => call.method === 'GET')).toHaveLength(2))
    await Promise.resolve()
    wrapper.unmount()
    expect(await Promise.all(both)).toEqual([{ kind: 'failed' }, { kind: 'failed' }])
    expect(texts.question.value).toBeNull()
    expect(toast.warningWithAction.mock.calls.map(([text]) => parts(text))).toEqual(
      Array(2).fill({ message: named('mediaConflict.left'), fix: en['mediaConflict.leftFix'] }),
    )
  })

  it('asks nobody when the refusal arrives afterwards, and names the file whose texts were not saved', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    const { texts, toast, wrapper } = await setup(server)
    const base = metaOf(server.item())
    server.elsewhere({ alt: 'Hafen im Winter' })
    server.onNextWrite(() => {
      wrapper.unmount()
    })
    expect(await texts.save({ ...file, fields: { alt: 'Hafen bei Nacht' }, base })).toEqual({ kind: 'failed' })
    expect(texts.question.value).toBeNull()
    expect(toast.warningWithAction).toHaveBeenCalledTimes(1)
    expect(parts(toast.warningWithAction.mock.calls[0]?.[0])).toEqual({
      message: named('mediaConflict.left'),
      fix: en['mediaConflict.leftFix'],
    })
    expect(server.item().alt).toBe('Hafen im Winter')
  })

  it('says of a file deleted meanwhile that it is gone', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    const { texts, toast, wrapper } = await setup(server)
    const base = metaOf(server.item())
    server.onNextWrite(() => {
      wrapper.unmount()
      server.remove()
    })
    expect(await texts.save({ ...file, fields: { alt: 'Hafen bei Nacht' }, base })).toEqual({ kind: 'gone' })
    expect(parts(toast.warningWithAction.mock.calls[0]?.[0])).toEqual({
      message: named('mediaConflict.leftGone'),
      fix: en['mediaConflict.leftGoneFix'],
    })
  })

  it('still stores texts that nobody else changed', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    const { texts, toast, wrapper } = await setup(server)
    const base = metaOf(server.item())
    server.elsewhere({ title: 'Von anderer Seite' })
    server.onNextWrite(() => {
      wrapper.unmount()
    })
    expect(await texts.save({ ...file, fields: { alt: 'Hafen bei Nacht' }, base })).toMatchObject({ kind: 'saved' })
    expect(toast.warning).not.toHaveBeenCalled()
    expect(toast.warningWithAction).not.toHaveBeenCalled()
  })
})

describe('the message that outlasts the view', () => {
  const writeText = vi.fn<(text: string) => Promise<void>>()

  beforeEach(() => {
    locales.value = ['de', 'en']
    writeText.mockReset().mockResolvedValue(undefined)
    stubClipboard(writeText)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  async function left(
    fields: Partial<Record<'alt' | 'title' | 'description', string | null>>,
    elsewhere: Record<string, string> = { alt: 'Hafen im Winter', title: 'Winterhafen' },
  ) {
    const server = mediaServer({ de: { alt: 'Hafen', title: 'Hafen' } })
    const { texts, toast, wrapper } = await setup(server)
    const base = metaOf(server.item())
    server.elsewhere(elsewhere)
    server.onNextWrite(() => {
      wrapper.unmount()
    })
    expect(await texts.save({ ...file, fields, base })).toEqual({ kind: 'failed' })
    return toast
  }

  it('stays open and offers to copy the unsaved text, confirmed on the button alone', async () => {
    const toast = await left({ alt: 'Hafen bei Nacht' })
    const [, action, timeout] = toast.warningWithAction.mock.calls[0] ?? []
    expect(action).toMatchObject({ label: en['mediaConflict.copy'], done: en['mediaConflict.copied'] })
    expect(timeout).toBe(0)
    expect(await action?.run()).toBeNull()
    expect(writeText).toHaveBeenCalledExactlyOnceWith(`${en['mediaViewer.alt']} (DE): Hafen bei Nacht`)
    expect(useToast().items).toEqual([])
  })

  it.each([
    [['de', 'en'], ` (DE)`],
    [['de'], ''],
  ])(
    'labels every unsaved text by field, and by language where the project has several: %j',
    async (project, language) => {
      locales.value = project
      const toast = await left({ alt: 'Hafen bei Nacht', title: 'Nachtaufnahme' })
      await toast.warningWithAction.mock.calls[0]?.[1].run()
      expect(writeText).toHaveBeenCalledExactlyOnceWith(
        `${en['mediaViewer.alt']}${language}: Hafen bei Nacht\n${en['mediaViewer.titleLabel']}${language}: Nachtaufnahme`,
      )
    },
  )

  it('lists the texts to select when they could not be copied', async () => {
    const toast = await left({ alt: 'Hafen bei Nacht' })
    onTestFinished(() => {
      useToast().clear()
    })
    writeText.mockRejectedValueOnce(new Error('denied'))
    const [text, action] = toast.warningWithAction.mock.calls[0] ?? []
    expect(linesOf(text ?? '')).toEqual([])
    const instead = (await action?.run()) ?? ''
    expect(linesOf(instead)).toEqual([`${en['mediaViewer.alt']} (DE): Hafen bei Nacht`])
    expect(parts(instead)).toEqual(parts(text))
    expect(useToast().items.map((item) => item.message)).toEqual([en['mediaConflict.copyFailed']])
  })

  it.each([
    ['name', { filename: 'hafen-nachts.jpg' }, `${en['mediaDetail.name']}: hafen-nachts.jpg`],
    [
      'origin',
      { provenance: { origin: 'ai' as const, tool: 'Bildwerk', model: 'b-2' } },
      `${en['mediaViewer.originLabel']}: ${en['media.provenance.ai']}\n${en['mediaViewer.tool']}: Bildwerk\n${en['mediaViewer.model']}: b-2`,
    ],
  ])('hands out the new %s of the same save too, as long as it is not stored', async (_what, input, lines) => {
    const typed = { ...file, fields: { alt: 'Hafen bei Nacht' } }
    const alt = `${en['mediaViewer.alt']} (DE): Hafen bei Nacht`
    const refused = () => ({ ok: false as const, error: 'refused', meta: { lostVersion: 'stale' } })
    const copied = async (
      send: (server: MediaServer) => ReturnType<MediaWrite['send']>,
      change: Record<string, string> = {},
    ) => {
      writeText.mockClear()
      const server = mediaServer({ de: { alt: 'Hafen' } })
      const { texts, toast, wrapper } = await setup(server)
      const base = metaOf(server.item())
      if (Object.keys(change).length > 0) server.elsewhere(change)
      else server.breakDown()
      wrapper.unmount()
      await texts.save({ ...typed, base, first: { input, send: () => send(server) } })
      const [text, action] = [...toast.warningWithAction.mock.calls, ...toast.errorWithAction.mock.calls][0] ?? []
      await action?.run()
      return { message: messageOf(text ?? ''), copied: writeText.mock.calls[0]?.[0] }
    }
    expect(await copied(() => Promise.resolve(refused()), { alt: 'Hafen im Winter' })).toEqual({
      message: en['mediaConflict.leftInputChanged'].replace('{name}', 'harbour.jpg'),
      copied: lines.startsWith(en['mediaDetail.name']) ? `${lines}\n${alt}` : `${alt}\n${lines}`,
    })
    expect(await copied((server) => Promise.resolve({ ok: true, result: server.item() }))).toEqual({
      message: `${en['mediaConflict.leftTexts'].replace('{name}', 'harbour.jpg')} ${en['reason.serverError']}`,
      copied: alt,
    })
  })

  it('says that the server failed, with the error id, and hands out the text', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    const { texts, toast, wrapper } = await setup(server)
    server.breakDown()
    server.onNextWrite(() => {
      wrapper.unmount()
    })
    expect(await texts.save({ ...file, fields: { alt: 'Hafen bei Nacht' }, base: metaOf(server.item()) })).toEqual({
      kind: 'failed',
    })
    expect(toast.errorWithAction).toHaveBeenCalledTimes(1)
    const [text, action, timeout] = toast.errorWithAction.mock.calls[0] ?? []
    expect(parts(text)).toEqual({
      message: `${en['mediaConflict.leftTexts'].replace('{name}', 'harbour.jpg')} ${en['reason.serverError']}`,
      fix: `${en['mediaConflict.leftFix']} ${en['reason.details.editor']}`,
    })
    expect(technicalOf(text ?? '').map((part) => part.errorId)).toEqual(['req-1'])
    expect(timeout).toBe(0)
    await action?.run()
    expect(writeText).toHaveBeenCalledExactlyOnceWith(`${en['mediaViewer.alt']} (DE): Hafen bei Nacht`)
  })

  it('words a server error with a reason it has no words for as before', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    const answer = server.api
    const { texts, toast, wrapper } = await setup({
      ...server,
      api: (route, options) =>
        options?.body === undefined
          ? answer(route, options)
          : Promise.reject(
              new ApiError(500, 'broken', 'INTERNAL', false, undefined, undefined, { reason: 'something-new' }),
            ),
    })
    server.onNextWrite(() => {})
    wrapper.unmount()
    await texts.save({ ...file, fields: { alt: 'Hafen bei Nacht' }, base: metaOf(server.item()) })
    const said = parts([...toast.errorWithAction.mock.calls, ...toast.warningWithAction.mock.calls][0]?.[0])
    expect(said).toEqual({
      message: `${en['mediaConflict.leftTexts'].replace('{name}', 'harbour.jpg')} ${en['mediaConflict.serverError']}`,
      fix: en['mediaConflict.leftFix'],
    })
  })

  it('says that the server was not reached', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    const { texts, toast, wrapper } = await setup(server)
    server.breakDown('connection')
    server.onNextWrite(() => {
      wrapper.unmount()
    })
    await texts.save({ ...file, fields: { alt: 'Hafen bei Nacht' }, base: metaOf(server.item()) })
    const said = parts(toast.errorWithAction.mock.calls[0]?.[0])
    expect(said?.message).toContain(en['mediaConflict.leftTexts'].replace('{name}', 'harbour.jpg'))
    expect(said?.message).toContain(en['error.unreached'].split(' (')[0])
    expect(said?.message).not.toContain(en['reason.serverError'])
  })

  it.each([
    ['and once it is left', true],
    ['until leaving is called off', false],
  ] as const)('says it as soon as the view is being left, %s', async (_when, reached) => {
    const router = useRouter()
    const removeRoute = router.addRoute({ path: '/elsewhere', component: { render: () => null } })
    let settle = (_: boolean): void => {}
    const held = new Promise<boolean>((resolve) => {
      settle = resolve
    })
    const checked = vi.fn(() => held)
    const removeGuard = router.beforeResolve(checked)
    onTestFinished(async () => {
      removeGuard()
      removeRoute()
      await router.push('/')
    })
    const server = mediaServer({ de: { alt: 'Hafen' } })
    const { texts, toast, ops } = await setup(server)
    const save = () => texts.save({ ...file, fields: { alt: 'Hafen bei Nacht' }, base: metaOf(server.item()) })
    server.breakDown()
    const leaving = router.push('/elsewhere')
    await vi.waitFor(() => {
      expect(checked).toHaveBeenCalled()
    })
    await save()
    expect(toast.errorWithAction).toHaveBeenCalledTimes(1)
    settle(reached)
    await leaving
    await save()
    expect(toast.errorWithAction).toHaveBeenCalledTimes(reached ? 2 : 1)
    expect(messageOf(ops.error.value ?? '')).toContain(en['media.metaSaveFailed'].replace(/\.$/, ''))
  })

  it('leaves a failure to the view as long as it is open', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    const { texts, toast } = await setup(server)
    server.breakDown()
    await texts.save({ ...file, fields: { alt: 'Hafen bei Nacht' }, base: metaOf(server.item()) })
    expect([toast.error, toast.errorWithAction, toast.warningWithAction].map((show) => show.mock.calls.length)).toEqual(
      [0, 0, 0],
    )
  })

  it('names a text that was removed as empty', async () => {
    const toast = await left({ alt: null, title: 'Nachtaufnahme' })
    await toast.warningWithAction.mock.calls[0]?.[1].run()
    expect(writeText).toHaveBeenCalledExactlyOnceWith(
      `${en['mediaViewer.alt']} (DE): ${en['editor.conflictValueEmpty']}\n${en['mediaViewer.titleLabel']} (DE): Nachtaufnahme`,
    )
  })
})
