import { describe, expect, it } from 'vitest'
import { ref, nextTick, reactive } from 'vue'
import type { SerializedBlock } from '#kestrel-admin/types/kestrel'
import { useBlockTree } from './useBlockTree'
import { useEditFormHistory } from './useEditFormHistory'
import { useValueVersions } from './useValueVersions'
import { boundaryCast } from '#kestrel/cast'

const schemas = ref<Record<string, SerializedBlock>>({ hero: { name: 'hero', fields: {} } })

describe('useBlockTree aliases', () => {
  it("hydrates a block's alias from the given aliases map on load", () => {
    const model = ref<unknown[]>([{ id: 'a', type: 'hero', props: {} }])
    const aliases = ref<Record<string, string> | undefined>({ a: 'Intro teaser' })
    const tree = useBlockTree(model, schemas, () => 'new-id', undefined, aliases)
    expect(tree.blocks.value[0]?.alias).toBe('Intro teaser')
  })

  it('never writes the alias into the persisted body, and reports the alias map separately', async () => {
    const model = ref<unknown[]>([{ id: 'a', type: 'hero', props: {} }])
    const aliases = ref<Record<string, string> | undefined>(undefined)
    let savedAliases: Record<string, string> | undefined
    const tree = useBlockTree(
      model,
      schemas,
      () => 'new-id',
      undefined,
      aliases,
      (map) => {
        savedAliases = map
      },
    )
    tree.setAlias('a', 'Intro teaser')
    await nextTick()
    expect(model.value).toEqual([{ id: 'a', type: 'hero', props: {} }])
    expect(savedAliases).toEqual({ a: 'Intro teaser' })
  })

  it('routes a stripped body through the given setContent instead of the model ref, alongside the alias map', () => {
    const model = ref<unknown[]>([{ id: 'a', type: 'hero', props: {} }])
    const written: { body?: unknown[]; aliases?: Record<string, string> } = {}
    const tree = useBlockTree(
      model,
      schemas,
      () => 'new-id',
      (v) => {
        written.body = v
      },
      ref(undefined),
      (map) => {
        written.aliases = map
      },
    )
    tree.setAlias('a', 'Hero teaser')
    expect(written.body).toEqual([{ id: 'a', type: 'hero', props: {} }])
    expect(written.aliases).toEqual({ a: 'Hero teaser' })
  })
})

describe('useBlockTree paste and aliases', () => {
  const nodes = [
    { type: 'hero', alias: 'Free', props: {} },
    { type: 'hero', alias: 'Taken', props: {} },
  ]

  function treeWith(setAliases?: (map: Record<string, string>) => void) {
    let n = 0
    const model = ref<unknown[]>([{ id: 'a', type: 'hero', props: {} }])
    const aliases = ref<Record<string, string> | undefined>(setAliases ? { a: 'Taken' } : undefined)
    return useBlockTree(model, schemas, () => `new-${++n}`, undefined, aliases, setAliases)
  }

  it('keeps a pasted alias that is free, stores it in the alias map and reports the taken one', () => {
    let saved: Record<string, string> = {}
    const tree = treeWith((map) => {
      saved = map
    })

    const result = tree.paste(null, null, 'a', nodes)

    expect(result).toMatchObject({ insertedCount: 2, droppedAliases: ['Taken'], aliasesOff: false })
    expect(tree.blocks.value.map((b) => b.alias)).toEqual(['Taken', 'Free', undefined])
    expect(saved).toEqual({ a: 'Taken', 'new-1': 'Free' })
  })

  it('pastes no alias and says so when the content has no alias support', () => {
    const tree = treeWith()

    const result = tree.paste(null, null, 'a', nodes)

    expect(result).toMatchObject({ insertedCount: 2, droppedAliases: ['Free', 'Taken'], aliasesOff: true })
    expect(tree.blocks.value.slice(1).map((b) => b.alias)).toEqual([undefined, undefined])
  })
})

describe('useBlockTree edits and the undo history', () => {
  it('writes no alias map for an edit that leaves the aliases as they are', () => {
    const model = ref<unknown[]>([{ id: 'a', type: 'hero', props: { title: '' } }])
    const writes: { map: Record<string, string>; coalesceAs: string }[] = []
    const tree = useBlockTree(
      model,
      schemas,
      () => 'new-id',
      undefined,
      ref(undefined),
      (map, coalesceAs) => {
        writes.push({ map, coalesceAs })
      },
    )

    tree.setProp('a', 'title', 'Hello')
    expect(writes).toEqual([])

    tree.setAlias('a', 'Teaser')
    expect(writes).toEqual([{ map: { a: 'Teaser' }, coalesceAs: 'content:alias:a' }])
  })

  it('takes a burst of typing in a block back in one undo step, also when the content keeps block aliases', () => {
    const values = reactive<Record<string, unknown>>({
      body: [{ id: 'a', type: 'hero', props: { title: '' } }],
      blockAliases: { en: { a: 'Teaser' } },
    })
    const history = useEditFormHistory({ values, versions: useValueVersions(), onRestore: () => {} })
    const setField = (name: string, value: unknown, coalesceAs: string) => {
      history.recordHistory(coalesceAs)
      values[name] = value
    }
    const model = ref<unknown[]>(boundaryCast<unknown[]>(values.body, 'json'))
    const aliases = ref<Record<string, string> | undefined>({ a: 'Teaser' })
    const tree = useBlockTree(
      model,
      schemas,
      () => 'new-id',
      (v, coalesceAs) => setField('body', v, coalesceAs),
      aliases,
      (map, coalesceAs) => setField('blockAliases', { en: map }, coalesceAs),
    )

    let typed = ''
    for (const char of 'Hello world') {
      typed += char
      tree.setProp('a', 'title', typed)
    }
    history.undo()

    expect(values.body).toEqual([{ id: 'a', type: 'hero', props: { title: '' } }])
    expect(history.canUndo.value).toBe(false)
  })
})

describe('useBlockTree hidden blocks', () => {
  it('writes the flag into the body, takes it back in one undo step and keeps it through later edits', () => {
    const values = reactive<Record<string, unknown>>({ body: [{ id: 'a', type: 'hero', props: { title: '' } }] })
    const history = useEditFormHistory({ values, versions: useValueVersions(), onRestore: () => {} })
    const writes: string[] = []
    const model = ref<unknown[]>(boundaryCast<unknown[]>(values.body, 'json'))
    const tree = useBlockTree(
      model,
      schemas,
      () => 'new-id',
      (v, coalesceAs) => {
        writes.push(coalesceAs)
        history.recordHistory(coalesceAs)
        values.body = v
      },
    )

    tree.setHidden('a', true)
    expect(values.body).toEqual([{ id: 'a', type: 'hero', props: { title: '' }, hidden: true }])
    expect(writes).toEqual(['content:hidden:a'])

    tree.setProp('a', 'title', 'Hello')
    expect(values.body).toEqual([{ id: 'a', type: 'hero', props: { title: 'Hello' }, hidden: true }])

    history.undo()
    history.undo()
    expect(values.body).toEqual([{ id: 'a', type: 'hero', props: { title: '' } }])
  })

  it('removes the key when a block is shown again and writes nothing for a block that already has the state', () => {
    const model = ref<unknown[]>([{ id: 'a', type: 'hero', props: {}, hidden: true }])
    const written: unknown[][] = []
    const tree = useBlockTree(
      model,
      schemas,
      () => 'new-id',
      (v) => {
        written.push(v)
      },
    )

    tree.setHidden('a', true)
    expect(written).toEqual([])
    tree.setHidden('a', false)
    expect(written).toEqual([[{ id: 'a', type: 'hero', props: {} }]])
  })

  it('keeps a hidden block hidden when it is duplicated or pasted', () => {
    let n = 0
    const model = ref<unknown[]>([{ id: 'a', type: 'hero', props: {}, hidden: true }])
    const tree = useBlockTree(model, schemas, () => `new-${++n}`)

    tree.duplicate('a')
    tree.paste(null, null, null, [{ type: 'hero', hidden: true, props: {} }])

    expect(model.value).toEqual([
      { id: 'a', type: 'hero', props: {}, hidden: true },
      { id: 'new-1', type: 'hero', props: {}, hidden: true },
      { id: 'new-2', type: 'hero', props: {}, hidden: true },
    ])
  })

  it('keeps the flags of a body copied in from another language', async () => {
    const model = ref<unknown[]>([])
    const written: unknown[][] = []
    const tree = useBlockTree(
      model,
      schemas,
      () => 'new-id',
      (v) => {
        written.push(v)
      },
      ref({ x: 'Intro' }),
      () => {},
    )

    model.value = [{ id: 'x', type: 'hero', props: {}, hidden: true }]
    await nextTick()
    tree.setProp('x', 'title', 'Hallo')

    expect(tree.blocks.value[0]).toMatchObject({ alias: 'Intro', hidden: true })
    expect(written.at(-1)).toEqual([{ id: 'x', type: 'hero', props: { title: 'Hallo' }, hidden: true }])
  })
})
