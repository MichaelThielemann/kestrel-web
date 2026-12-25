import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { de } from '#kestrel-admin/i18n/de'
import { en } from '#kestrel-admin/i18n/en'
import { messageOf } from '../utils/display-text'
import { metaOf } from '../utils/media-meta'
import { mediaServer, onServer, type MediaServer } from './__fixtures__/media-server'
import { useActionDeps } from './useActionDeps'
import { useMediaOps } from './useMediaOps'
import { useMediaTextSave } from './useMediaTextSave'

async function setup(server: MediaServer) {
  let texts!: ReturnType<typeof useMediaTextSave>
  let ops!: ReturnType<typeof useMediaOps>
  const wrapper = await mountSuspended(defineComponent({
    setup() {
      ops = useMediaOps()
      texts = useMediaTextSave({ deps: onServer(useActionDeps(), server), ops: ops.port, refresh: () => Promise.resolve() })
      return () => h('div')
    },
  }))
  return { texts, ops, wrapper }
}

const known = (key: keyof typeof en) => [en[key], de[key]]

describe('saving texts of a file for the version they were read with', () => {
  it('sends nothing when the version is unknown and says why, with the fix', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    const { texts, ops } = await setup(server)
    const first = vi.fn()
    const outcome = await texts.save({ id: 'a', locale: 'de', fields: { alt: 'Hafen bei Nacht' }, base: { ...metaOf(server.item()), updatedAt: null }, first })
    expect(outcome).toEqual({ kind: 'failed' })
    expect(first).not.toHaveBeenCalled()
    expect(server.calls).toEqual([])
    const shown = ops.error.value
    expect(known('mediaConflict.versionUnknown')).toContain(shown === null ? null : messageOf(shown))
    expect(shown).toMatchObject({ fix: expect.stringContaining('updatedAt') as unknown })
  })

  it('stores a text typed on both sides alike without a second write', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    const { texts } = await setup(server)
    const base = metaOf(server.item())
    server.elsewhere({ alt: 'Hafen bei Nacht' })
    const outcome = await texts.save({ id: 'a', locale: 'de', fields: { alt: 'Hafen bei Nacht' }, base })
    expect(outcome).toMatchObject({ kind: 'saved', item: { alt: 'Hafen bei Nacht', updatedAt: 2 } })
    expect(server.writes()).toHaveLength(1)
  })

  it('asks again when the text changes once more while the first question is open', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    const { texts } = await setup(server)
    const base = metaOf(server.item())
    server.elsewhere({ alt: 'Hafen im Winter' })
    const saving = texts.save({ id: 'a', locale: 'de', fields: { alt: 'Hafen bei Nacht' }, base })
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
    const saving = texts.save({ id: 'a', locale: 'de', fields: { alt: null }, base })
    await vi.waitFor(() => expect(texts.question.value?.conflict).toMatchObject({ kind: 'overlap', fields: ['alt'] }))
    texts.question.value?.answer(['alt'])
    await saving
    expect(server.item().alt).toBeNull()
  })

  it('ends as gone on editing when the view goes away while it asks', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    const { texts, wrapper } = await setup(server)
    const base = metaOf(server.item())
    server.elsewhere({ alt: 'Hafen im Winter' })
    const saving = texts.save({ id: 'a', locale: 'de', fields: { alt: 'Hafen bei Nacht' }, base })
    await vi.waitFor(() => expect(texts.question.value).not.toBeNull())
    wrapper.unmount()
    expect(await saving).toEqual({ kind: 'open' })
  })
})
