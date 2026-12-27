import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, reactive } from 'vue'
import { draftKey, type DraftEntry, type DraftStore } from '../utils/draft-store'
import { collectLeaveItems } from '../utils/account-state'
import { useEditDraft, type UseEditDraftOptions } from './useEditDraft'
import { spyOnTimer } from '../utils/__fixtures__/timers'

function memoryStore(initial: Record<string, DraftEntry> = {}) {
  const entries = new Map(Object.entries(initial))
  const puts: string[] = []
  const store: DraftStore = {
    get: (key) => Promise.resolve(entries.get(key)),
    put: (key, entry) => {
      entries.set(key, entry)
      puts.push(key)
      return Promise.resolve()
    },
    remove: (key) => {
      entries.delete(key)
      return Promise.resolve()
    },
  }
  return { store, entries, puts }
}

const SITE = '/'
const key = (account: string, collection: string, id: string, locale: string, site = SITE) =>
  draftKey(site, account, collection, id, locale)
const KEY = key('u1', 'pages', 'p1', 'de')
const entry = (values: Record<string, unknown>, updatedAt: number | null = 100): DraftEntry => ({
  values,
  updatedAt,
  savedAt: 1,
})

async function mountDraft(
  over: Partial<UseEditDraftOptions> & { store: DraftStore },
  loaded: Record<string, unknown> = { title: 'Saved', teaser: '' },
) {
  const values = reactive<Record<string, unknown>>({ ...loaded })
  const baseline = { ...loaded }
  const applied: [string, unknown][] = []
  let draft!: ReturnType<typeof useEditDraft>
  const wrapper = await mountSuspended(
    defineComponent({
      setup() {
        draft = useEditDraft({
          site: SITE,
          account: 'u1',
          collection: 'pages',
          id: 'p1',
          locale: () => 'de',
          values,
          dirtyKeys: () =>
            Object.keys(values).filter((name) => JSON.stringify(values[name]) !== JSON.stringify(baseline[name])),
          loadedUpdatedAt: () => 100,
          fieldKeys: () => ['title', 'teaser'],
          apply: (name, value) => {
            applied.push([name, value])
            values[name] = value
          },
          delayMs: 500,
          ...over,
        })
        return () => h('div')
      },
    }),
  )
  return { wrapper, values, baseline, applied, draft }
}

describe('useEditDraft', () => {
  it('offers no draft whose fields hold what the form holds, by the comparison of the form', async () => {
    const { store, entries } = memoryStore({ [KEY]: entry({ title: 'Saved', teaser: null }) })
    const { wrapper, draft } = await mountDraft({ store, equal: (_, a, b) => (a || null) === (b || null) })
    await draft.begin()
    expect(draft.offer.value).toBeNull()
    await vi.waitFor(() => expect(entries.has(KEY)).toBe(false))
    wrapper.unmount()
  })

  describe('with a field that stands for a stored null', () => {
    const equal = (_: string, a: unknown, b: unknown): boolean => (a || null) === (b || null)
    const nulls = (...names: string[]) => ({
      equal,
      isNull: (name: string) => names.includes(name),
      nullDiffers: (name: string, isNull: boolean) => names.includes(name) !== isNull,
    })

    it('names it in the draft', async () => {
      const { store, entries } = memoryStore()
      const { wrapper, values, draft } = await mountDraft({ store, ...nulls('title') })
      await draft.begin()
      values.title = ''
      values.teaser = 'Typed'
      draft.afterSave()
      await vi.waitFor(() =>
        expect(entries.get(KEY)).toMatchObject({ values: { title: '', teaser: 'Typed' }, nulls: ['title'] }),
      )
      wrapper.unmount()
    })

    it.each([
      [['teaser'], [], true],
      [[], ['teaser'], false],
    ])('offers a draft that differs in nothing else, and restores it: %j over %j', async (kept, stored, isNull) => {
      const { store } = memoryStore({ [KEY]: { ...entry({ teaser: '' }), nulls: kept } })
      const applied: unknown[] = []
      const { wrapper, draft } = await mountDraft({
        store,
        ...nulls(...stored),
        apply: (...args) => {
          applied.push(args)
        },
      })
      await draft.begin()
      expect(draft.offer.value?.changes).toEqual({ teaser: '' })
      draft.restore()
      expect(applied).toEqual([['teaser', '', isNull]])
      wrapper.unmount()
    })

    it('takes a draft written before the names were kept as it is', async () => {
      const { store } = memoryStore({ [KEY]: entry({ title: 'Typed', teaser: '' }) })
      const applied: unknown[] = []
      const { wrapper, draft } = await mountDraft({
        store,
        ...nulls('teaser'),
        apply: (...args) => {
          applied.push(args)
        },
      })
      await draft.begin()
      expect(draft.offer.value?.changes).toEqual({ title: 'Typed' })
      draft.restore()
      expect(applied).toEqual([['title', 'Typed', undefined]])
      wrapper.unmount()
    })
  })

  it('offers to copy what was typed where the browser keeps no draft', async () => {
    const { store } = memoryStore()
    const { wrapper, values, draft } = await mountDraft({ store: { ...store, put: () => Promise.resolve() } })
    await draft.begin()
    values.title = 'Typed'
    await nextTick()

    await expect(collectLeaveItems()).resolves.toEqual([{ kind: 'lost', what: 'pages', text: 'title: Typed' }])
    wrapper.unmount()
  })

  it('reports input a field holds, which no draft keeps, as lost', async () => {
    const { store } = memoryStore()
    const { wrapper, draft } = await mountDraft({ store, held: () => [{ label: 'Data', text: '{ "a": ' }] })
    await draft.begin()

    await expect(collectLeaveItems()).resolves.toEqual([{ kind: 'lost', what: 'pages', text: 'Data: { "a": ' }])
    wrapper.unmount()
  })

  it('leaves an older draft that is still on offer until the person replaces it with the new text', async () => {
    const { store, entries } = memoryStore({ [KEY]: entry({ title: 'Old draft', teaser: '' }) })
    const { wrapper, values, draft } = await mountDraft({ store })
    await draft.begin()
    values.title = 'New text'
    await nextTick()

    const [item] = await collectLeaveItems()
    expect(entries.get(KEY)?.values).toEqual({ title: 'Old draft', teaser: '' })
    expect(item).toMatchObject({ kind: 'older-draft', what: 'pages', text: 'title: New text', savedAt: 1 })
    if (item?.kind === 'older-draft') await item.replace()

    expect(entries.get(KEY)?.values).toEqual({ title: 'New text' })
    wrapper.unmount()
  })

  it('keeps what was just typed before the page is left for another account', async () => {
    const { store, entries } = memoryStore()
    const { wrapper, values, draft } = await mountDraft({ store, delayMs: 60_000 })
    await draft.begin()
    values.title = 'Typed'
    await nextTick()

    const report = await collectLeaveItems()

    expect(report).toEqual([{ kind: 'kept', what: 'pages' }])
    expect(entries.get(KEY)?.values).toEqual({ title: 'Typed' })
    wrapper.unmount()
  })

  it('reports the text as lost when the browser store never answers', async () => {
    const { store } = memoryStore()
    store.put = () => new Promise<void>(() => {})
    const { wrapper, values, draft } = await mountDraft({ store, delayMs: 60_000 })
    await draft.begin()
    values.title = 'Typed'
    await nextTick()

    vi.useFakeTimers()
    const report = collectLeaveItems()
    await vi.advanceTimersByTimeAsync(2500)

    await expect(report).resolves.toEqual([{ kind: 'lost', what: 'pages', text: 'title: Typed' }])
    wrapper.unmount()
    vi.useRealTimers()
  })

  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('keeps every change after the first one, not only the first', async () => {
    const { store, entries } = memoryStore()
    const { values, draft } = await mountDraft({ store })
    await draft.begin()

    const delays = spyOnTimer('setTimeout')
    values.title = 'One'
    await vi.advanceTimersByTimeAsync(500)
    expect(entries.get(KEY)?.values.title).toBe('One')
    expect(delays()).toContain(500)

    values.title = 'Two'
    await vi.advanceTimersByTimeAsync(500)
    expect(entries.get(KEY)).toMatchObject({ values: { title: 'Two' }, updatedAt: 100 })
  })

  it('writes 500 ms after a change when no delay is given', async () => {
    const { store, entries } = memoryStore()
    const { values, draft } = await mountDraft({ store, delayMs: undefined })
    await draft.begin()

    values.title = 'One'
    await vi.advanceTimersByTimeAsync(499)
    expect(entries.get(KEY)).toBeUndefined()
    await vi.advanceTimersByTimeAsync(1)
    expect(entries.get(KEY)?.values.title).toBe('One')
  })

  it('writes the last input at once when the editor is left before the delay is over', async () => {
    const { store, entries } = memoryStore()
    const { wrapper, values, draft } = await mountDraft({ store })
    await draft.begin()

    values.title = 'Typed just now'
    wrapper.unmount()
    await vi.advanceTimersByTimeAsync(0)

    expect(entries.get(KEY)?.values.title).toBe('Typed just now')
  })

  it('removes the draft once the form is back at the saved content', async () => {
    const { store, entries } = memoryStore({ [KEY]: entry({ title: 'Old draft', teaser: '' }) })
    const { values, draft } = await mountDraft({ store })
    await draft.begin()
    draft.discard()

    values.title = 'Changed'
    await vi.advanceTimersByTimeAsync(500)
    expect(entries.has(KEY)).toBe(true)
    values.title = 'Saved'
    await vi.advanceTimersByTimeAsync(500)
    expect(entries.has(KEY)).toBe(false)
  })

  it('offers a stored draft that differs from the loaded record and writes nothing while the offer is open', async () => {
    const { store, entries, puts } = memoryStore({ [KEY]: entry({ title: 'Draft title', teaser: '' }) })
    const { values, draft } = await mountDraft({ store })
    await draft.begin()

    expect(draft.offer.value).toEqual({ changes: { title: 'Draft title' }, savedAt: 1, stale: false })
    values.title = 'Typed meanwhile'
    await vi.advanceTimersByTimeAsync(1000)
    expect(puts).toEqual([])
    expect(entries.get(KEY)?.values.title).toBe('Draft title')
  })

  it('withdraws the offer once the form holds the draft values, and keeps the form from then on', async () => {
    const { store, entries } = memoryStore({ [KEY]: entry({ title: 'Draft title', teaser: '' }) })
    const { values, draft } = await mountDraft({ store })
    await draft.begin()
    expect(draft.offer.value).not.toBeNull()

    values.title = 'Draft title'
    await vi.advanceTimersByTimeAsync(0)
    expect(draft.offer.value).toBeNull()

    values.title = 'Draft title, typed on'
    await vi.advanceTimersByTimeAsync(1000)
    expect(entries.get(KEY)?.values.title).toBe('Draft title, typed on')
  })

  it('offers nothing and drops a stored draft that equals the loaded record', async () => {
    const { store, entries } = memoryStore({ [KEY]: entry({ title: 'Saved', teaser: '' }) })
    const { draft } = await mountDraft({ store })
    await draft.begin()
    await vi.advanceTimersByTimeAsync(0)

    expect(draft.offer.value).toBeNull()
    expect(entries.has(KEY)).toBe(false)
  })

  it('says when the saved record changed after the draft was started', async () => {
    const { store } = memoryStore({ [KEY]: entry({ title: 'Draft title' }, 50) })
    const { draft } = await mountDraft({ store })
    await draft.begin()

    expect(draft.offer.value?.stale).toBe(true)
  })

  it('restores only the fields the form still has and that differ, all with the same undo key', async () => {
    const { store } = memoryStore({ [KEY]: entry({ title: 'Draft title', teaser: '', removedField: 'x' }) })
    const { values, applied, draft } = await mountDraft({ store })
    await draft.begin()

    draft.restore()

    expect(applied).toEqual([['title', 'Draft title']])
    expect(values.title).toBe('Draft title')
    expect(draft.offer.value).toBeNull()
    await vi.advanceTimersByTimeAsync(500)
  })

  it('keeps the restored content as a draft', async () => {
    const { store, entries } = memoryStore({ [KEY]: entry({ title: 'Draft title' }) })
    const { draft } = await mountDraft({ store })
    await draft.begin()

    draft.restore()
    await vi.advanceTimersByTimeAsync(500)

    expect(entries.get(KEY)?.values.title).toBe('Draft title')
  })

  it('removes the draft when it is discarded', async () => {
    const { store, entries } = memoryStore({ [KEY]: entry({ title: 'Draft title' }) })
    const { draft } = await mountDraft({ store })
    await draft.begin()

    draft.discard()
    await vi.advanceTimersByTimeAsync(0)

    expect(draft.offer.value).toBeNull()
    expect(entries.has(KEY)).toBe(false)
  })

  it('removes the draft after a save and keeps an input made while it was saving', async () => {
    const { store, entries } = memoryStore({ [KEY]: entry({ title: 'Draft title' }) })
    const { values, baseline, draft } = await mountDraft({ store })
    await draft.begin()
    draft.discard()
    values.title = 'Sent to the server'
    await vi.advanceTimersByTimeAsync(500)
    expect(entries.has(KEY)).toBe(true)

    baseline.title = 'Sent to the server'
    draft.afterSave()
    await vi.advanceTimersByTimeAsync(0)
    expect(entries.has(KEY)).toBe(false)

    values.title = 'Typed while saving'
    draft.afterSave()
    await vi.advanceTimersByTimeAsync(0)
    expect(entries.get(KEY)?.values.title).toBe('Typed while saving')
  })

  it('keeps only the fields that differ from the saved record, so restoring never reverts what was not touched', async () => {
    const { store, entries } = memoryStore()
    const { values, draft } = await mountDraft({ store })
    await draft.begin()

    values.title = 'Edited'
    await vi.advanceTimersByTimeAsync(500)

    expect(entries.get(KEY)?.values).toEqual({ title: 'Edited' })
  })

  it('does not offer a German draft in the English editor, nor one of another site on the same origin', async () => {
    const { store } = memoryStore({
      [key('u1', 'pages', 'p1', 'de')]: entry({ title: 'Deutsch' }),
      [key('u1', 'pages', 'p1', 'en', '/other/')]: entry({ title: 'Other site' }),
    })
    const { draft } = await mountDraft({ store, locale: () => 'en' })
    await draft.begin()

    expect(draft.offer.value).toBeNull()
  })

  it('goes on without an offer when reading the stored draft never answers', async () => {
    const hanging: DraftStore = {
      get: () => new Promise(() => undefined),
      put: () => Promise.resolve(),
      remove: () => Promise.resolve(),
    }
    const { draft } = await mountDraft({ store: hanging })
    const begun = draft.begin()
    await vi.advanceTimersByTimeAsync(2000)
    await begun

    expect(draft.offer.value).toBeNull()
  })

  it('keeps one draft per account, collection, record and language', async () => {
    const other = {
      [key('u2', 'pages', 'p1', 'de')]: entry({ title: 'Other account' }),
      [key('u1', 'pages', 'p1', 'en')]: entry({ title: 'English' }),
      [key('u1', 'news', 'p1', 'de')]: entry({ title: 'Other type' }),
    }
    const { store } = memoryStore(other)
    const { draft } = await mountDraft({ store })
    await draft.begin()

    expect(draft.offer.value).toBeNull()
  })

  it('keys a new record by its language without an id of its own and without the saved time', async () => {
    const { store, entries } = memoryStore()
    const { values, draft } = await mountDraft({ store, id: 'new', loadedUpdatedAt: () => null })
    await draft.begin()

    values.title = 'Brand new'
    await vi.advanceTimersByTimeAsync(500)

    expect(entries.get(key('u1', 'pages', 'new', 'de'))).toMatchObject({
      values: { title: 'Brand new' },
      updatedAt: null,
    })
  })

  it('keeps nothing without a signed-in account', async () => {
    const { store, puts } = memoryStore({ [KEY]: entry({ title: 'Draft title' }) })
    const { values, draft } = await mountDraft({ store, account: null })
    await draft.begin()

    values.title = 'Changed'
    await vi.advanceTimersByTimeAsync(1000)

    expect(draft.offer.value).toBeNull()
    expect(puts).toEqual([])
  })

  it('goes on without a draft when the storage fails', async () => {
    const failing: DraftStore = {
      get: () => Promise.reject(new Error('blocked')),
      put: () => Promise.reject(new Error('blocked')),
      remove: () => Promise.reject(new Error('blocked')),
    }
    const { values, draft } = await mountDraft({ store: failing })
    await draft.begin()

    values.title = 'Changed'
    await vi.advanceTimersByTimeAsync(1000)

    expect(draft.offer.value).toBeNull()
  })
})
