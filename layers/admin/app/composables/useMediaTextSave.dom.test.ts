import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { en } from '#kestrel-admin/i18n/en'
import type { RefreshPort } from '../actions/types'
import { fixOf, messageOf, type DisplayText } from '../utils/display-text'
import { holdSystemManager } from '../utils/reason-text'
import { metaOf } from '../utils/media-meta'
import { mediaServer, onServer, type MediaServer } from './__fixtures__/media-server'
import { useActionDeps } from './useActionDeps'
import { useMediaOps } from './useMediaOps'
import { useMediaTextSave } from './useMediaTextSave'

async function setup(server: MediaServer, refresh: RefreshPort = () => Promise.resolve()) {
  const said = () => vi.fn<(message: DisplayText, timeout?: number) => unknown>()
  const toast = { success: said(), error: said(), warning: said(), info: said() }
  let texts!: ReturnType<typeof useMediaTextSave>
  let ops!: ReturnType<typeof useMediaOps>
  const wrapper = await mountSuspended(defineComponent({
    setup() {
      ops = useMediaOps()
      texts = useMediaTextSave({ deps: onServer({ ...useActionDeps(), toast }, server), ops: ops.port, refresh })
      return () => h('div')
    },
  }))
  return { texts, ops, toast, wrapper }
}

const file = { id: 'a', name: 'harbour.jpg', locale: 'de' }
const parts = (text: DisplayText | null | undefined) => (text ? { message: messageOf(text), fix: fixOf(text) } : null)
const asked = (texts: ReturnType<typeof useMediaTextSave>) => vi.waitFor(() => {
  const question = texts.question.value
  if (question === null) throw new Error('nothing is asked')
  return question
})

describe('saving texts of a file for the version they were read with', () => {
  afterEach(() => { holdSystemManager(false) })

  it('sends nothing when the version is unknown and says why, with the fix, and names the key of the field only to who manages the system', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    const { texts, ops } = await setup(server)
    const first = vi.fn()
    const save = () => texts.save({ ...file, fields: { alt: 'Hafen bei Nacht' }, base: { ...metaOf(server.item()), updatedAt: null }, first })
    expect(await save()).toEqual({ kind: 'failed' })
    expect(first).not.toHaveBeenCalled()
    expect(server.calls).toEqual([])
    expect(parts(ops.error.value)).toEqual({ message: en['mediaConflict.versionUnknown'], fix: en['mediaConflict.versionUnknownFix'] })
    expect(ops.errorTone.value).toBe('warning')
    expect(en['mediaConflict.versionUnknown'] + en['mediaConflict.versionUnknownFix']).not.toContain('updatedAt')

    holdSystemManager(true)
    await save()
    expect(parts(ops.error.value)).toEqual({ message: en['mediaConflict.versionUnknown'], fix: en['mediaConflict.versionUnknownFixManager'] })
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
    await vi.waitFor(() => expect(texts.question.value?.conflict).toMatchObject({ stored: { values: { alt: 'Hafen im Sommer' } } }))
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
    expect(parts(first.ops.error.value)).toEqual({ message: en['mediaConflict.gone'], fix: en['mediaConflict.goneFix'] })
    expect(first.ops.errorTone.value).toBe('warning')

    const busy = mediaServer({ de: { alt: 'Hafen' } })
    const second = await setup(busy)
    const again = () => { busy.elsewhere({ folder: `f${busy.writes().length}` }); busy.onNextWrite(again) }
    busy.onNextWrite(again)
    expect(await second.texts.save({ ...file, fields: { alt: 'Hafen bei Nacht' }, base: metaOf(busy.item()) })).toEqual({ kind: 'failed' })
    expect(parts(second.ops.error.value)).toEqual({ message: en['mediaConflict.busy'], fix: en['mediaConflict.busyFix'] })
    expect(second.ops.errorTone.value).toBe('warning')

    const broken = mediaServer({ de: { alt: 'Hafen' } })
    const third = await setup(broken)
    broken.breakDown()
    expect(await third.texts.save({ ...file, fields: { alt: 'Hafen bei Nacht' }, base: metaOf(broken.item()) })).toEqual({ kind: 'failed' })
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
    const first = vi.fn(async (_version: number, reload: RefreshPort) => {
      server.elsewhere({ filename: 'neu.jpg' })
      await reload()
      return { ok: true as const, result: server.item() }
    })
    expect(await texts.save({ ...file, fields: { alt: 'Hafen bei Nacht' }, base: metaOf(server.item()), first })).toMatchObject({ kind: 'saved' })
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

    const first = texts.save({ id: 'a', name: 'first.jpg', locale: 'de', fields: { alt: 'Hafen bei Nacht' }, base: german })
    const asking = await asked(texts)
    const second = texts.save({ id: 'a', name: 'second.jpg', locale: 'en', fields: { alt: 'Harbour at night' }, base: english })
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
    expect(toast.warning.mock.calls.map(([text]) => parts(text))).toEqual(Array(2).fill({ message: named('mediaConflict.left'), fix: en['mediaConflict.leftFix'] }))
  })

  it('asks nobody when the refusal arrives afterwards, and names the file whose texts were not saved', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    const { texts, toast, wrapper } = await setup(server)
    const base = metaOf(server.item())
    server.elsewhere({ alt: 'Hafen im Winter' })
    server.onNextWrite(() => { wrapper.unmount() })
    expect(await texts.save({ ...file, fields: { alt: 'Hafen bei Nacht' }, base })).toEqual({ kind: 'failed' })
    expect(texts.question.value).toBeNull()
    expect(toast.warning).toHaveBeenCalledTimes(1)
    expect(parts(toast.warning.mock.calls[0]?.[0])).toEqual({ message: named('mediaConflict.left'), fix: en['mediaConflict.leftFix'] })
    expect(server.item().alt).toBe('Hafen im Winter')
  })

  it('says of a file deleted meanwhile that it is gone', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    const { texts, toast, wrapper } = await setup(server)
    const base = metaOf(server.item())
    server.onNextWrite(() => { wrapper.unmount(); server.remove() })
    expect(await texts.save({ ...file, fields: { alt: 'Hafen bei Nacht' }, base })).toEqual({ kind: 'gone' })
    expect(parts(toast.warning.mock.calls[0]?.[0])).toEqual({ message: named('mediaConflict.leftGone'), fix: en['mediaConflict.leftGoneFix'] })
  })

  it('still stores texts that nobody else changed', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    const { texts, toast, wrapper } = await setup(server)
    const base = metaOf(server.item())
    server.elsewhere({ title: 'Von anderer Seite' })
    server.onNextWrite(() => { wrapper.unmount() })
    expect(await texts.save({ ...file, fields: { alt: 'Hafen bei Nacht' }, base })).toMatchObject({ kind: 'saved' })
    expect(toast.warning).not.toHaveBeenCalled()
  })
})
