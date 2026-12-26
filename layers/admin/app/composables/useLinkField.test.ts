import { computed, nextTick, reactive, ref, effectScope } from 'vue'
import { describe, expect, it } from 'vitest'
import type { LinkType, LinkValue } from '#kestrel-admin/types/kestrel'
import { boundaryCast } from '#kestrel/cast'
import { useEditFormHistory } from './useEditFormHistory'
import { useValueVersions } from './useValueVersions'
import { useLinkField } from './useLinkField'

async function settle(): Promise<void> {
  for (let i = 0; i < 4; i++) await nextTick()
}

const ALLOWED = ref<LinkType[]>(['external', 'internal', 'email', 'tel'])

describe('useLinkField writes to the model', () => {
  function mountField(initial: LinkValue | null) {
    const store = ref<LinkValue | null>(initial)
    const writes: (LinkValue | null)[] = []
    const model = computed<LinkValue | null>({
      get: () => store.value,
      set: (value) => {
        writes.push(value)
        store.value = value
      },
    })
    const field = useLinkField(model, ALLOWED)
    return { store, writes, field }
  }

  it('does not write back after reseeding from an outside change', async () => {
    const { store, writes } = mountField({ type: 'external', url: 'https://a.example' })

    store.value = { type: 'external', url: 'https://b.example', label: 'B' }
    await settle()

    expect(writes).toEqual([])
  })

  it('does not write back when the model is cleared from outside', async () => {
    const { store, writes } = mountField({ type: 'external', url: 'https://a.example' })

    store.value = null
    await settle()

    expect(writes).toEqual([])
  })

  it('writes the built value when the editor types', async () => {
    const { writes, field } = mountField({ type: 'external', url: 'https://a.example' })

    field.url.value = ' https://c.example '
    await settle()

    expect(writes).toEqual([{ type: 'external', url: ' https://c.example ' }])
  })

  it('takes an address of nothing but spaces for none', async () => {
    const { writes, field } = mountField({ type: 'email', email: 'a@example.com' })

    field.email.value = ' \t '
    await settle()

    expect(writes).toEqual([null])
  })
})

describe('useLinkField with the edit history', () => {
  function mountHistory() {
    const values = reactive<Record<string, unknown>>({ link: { type: 'external', url: 'https://a.example' } })
    const history = useEditFormHistory({ values, versions: useValueVersions(), onRestore: () => {} })
    const model = computed<LinkValue | null>({
      get: () => boundaryCast<LinkValue | null | undefined>(values.link, 'json') ?? null,
      set: (value) => {
        history.recordHistory('link')
        values.link = value
      },
    })
    const field = useLinkField(model, ALLOWED)
    return { values, history, field }
  }

  it('keeps redo after undoing a link edit', async () => {
    const { values, history, field } = mountHistory()

    field.url.value = 'https://b.example'
    await settle()
    expect(history.canUndo.value).toBe(true)

    history.undo()
    await settle()

    expect(values.link).toEqual({ type: 'external', url: 'https://a.example' })
    expect(history.canRedo.value).toBe(true)

    history.redo()
    await settle()

    expect(values.link).toEqual({ type: 'external', url: 'https://b.example' })
  })

  it('records no history step for the undo itself', async () => {
    const { history, field } = mountHistory()

    field.url.value = 'https://b.example'
    await settle()
    history.undo()
    await settle()

    expect(history.canUndo.value).toBe(false)
  })
})

describe('useLinkField and the link text', () => {
  function mounted(initial: unknown) {
    const model = ref(boundaryCast<LinkValue | null>(initial, 'host'))
    const allowed = ref<LinkType[]>(['external'])
    const scope = effectScope()
    const field = scope.run(() => useLinkField(model, allowed))!
    return { model, field }
  }

  it.each([' Read on ', '   '])('keeps %j as typed, also where only the address changes', async (label) => {
    const { model, field } = mounted({ type: 'external', url: 'https://a.example', label })
    field.url.value = 'https://b.example'
    await nextTick()
    expect(model.value).toEqual({ type: 'external', url: 'https://b.example', label })
  })

  it('takes the edit of a stored link text that has no address', async () => {
    const { model, field } = mounted({ type: 'external', label: 'Read on' })
    field.label.value = 'Read more'
    await nextTick()
    expect(model.value).toBeNull()
    expect(field.unaddressed.value).toBe('text')
  })
})
