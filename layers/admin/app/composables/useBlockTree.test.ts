import { describe, expect, it } from 'vitest'
import { ref, nextTick } from 'vue'
import type { SerializedBlock } from '#kestrel-admin/types/kestrel'
import { useBlockTree } from './useBlockTree'

const schemas = ref<Record<string, SerializedBlock>>({ hero: { name: 'hero', fields: {} } })

describe('useBlockTree aliases', () => {
  it('hydrates a block\'s alias from the given aliases map on load', () => {
    const model = ref<unknown[]>([{ id: 'a', type: 'hero', props: {} }])
    const aliases = ref<Record<string, string> | undefined>({ a: 'Intro teaser' })
    const tree = useBlockTree(model, schemas, () => 'new-id', undefined, aliases)
    expect(tree.blocks.value[0]?.alias).toBe('Intro teaser')
  })

  it('never writes the alias into the persisted body, and reports the alias map separately', async () => {
    const model = ref<unknown[]>([{ id: 'a', type: 'hero', props: {} }])
    const aliases = ref<Record<string, string> | undefined>(undefined)
    let savedAliases: Record<string, string> | undefined
    const tree = useBlockTree(model, schemas, () => 'new-id', undefined, aliases, (map) => { savedAliases = map })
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
      (v) => { written.body = v },
      ref(undefined),
      (map) => { written.aliases = map },
    )
    tree.setAlias('a', 'Hero teaser')
    expect(written.body).toEqual([{ id: 'a', type: 'hero', props: {} }])
    expect(written.aliases).toEqual({ a: 'Hero teaser' })
  })
})

describe('useBlockTree paste and aliases', () => {
  const nodes = [{ type: 'hero', alias: 'Free', props: {} }, { type: 'hero', alias: 'Taken', props: {} }]

  function treeWith(setAliases?: (map: Record<string, string>) => void) {
    let n = 0
    const model = ref<unknown[]>([{ id: 'a', type: 'hero', props: {} }])
    const aliases = ref<Record<string, string> | undefined>(setAliases ? { a: 'Taken' } : undefined)
    return useBlockTree(model, schemas, () => `new-${++n}`, undefined, aliases, setAliases)
  }

  it('keeps a pasted alias that is free, stores it in the alias map and reports the taken one', () => {
    let saved: Record<string, string> = {}
    const tree = treeWith((map) => { saved = map })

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
