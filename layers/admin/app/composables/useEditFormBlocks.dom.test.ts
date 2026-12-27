import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { getQuery, readBody, setResponseStatus } from 'h3'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h, nextTick, provide, type Component } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import { en } from '#kestrel-admin/i18n/en'
import type { AdminSchema, Document } from '#kestrel-admin/types/api'
import type { FieldDef, SerializedField } from '#kestrel-admin/types/kestrel'
import FieldRepeater from '../components/field/Repeater.vue'
import { plainText } from '../utils/display-text'
import { editorFormContextKey, type EditorFormContext } from '../utils/editor-form-context'
import { rowMemoryKey } from '../utils/row-memory'
import { useBlockAliases } from './useBlockAliases'
import { useBlocks } from './useBlocks'
import { useBlockTree } from './useBlockTree'
import { useEditForm } from './useEditForm'

const { schema } = vi.hoisted(() => {
  const titleField: SerializedField = { type: 'text', required: true, unique: false, localized: true, label: 'Title' }
  const bodyField: SerializedField = { type: 'json', required: false, unique: false, localized: true, label: 'Body' }
  const aliasesField: SerializedField = { type: 'json', required: false, unique: false, localized: false }
  const collection = (name: string, withAliases: boolean): AdminSchema['collections'][number] => ({
    name,
    mode: 'multi',
    translatable: true,
    routed: false,
    published: false,
    hasSlug: false,
    seo: false,
    status: false,
    layoutField: false,
    blocks: { enabled: true },
    editor: 'blocks',
    nav: true,
    placement: 'rail',
    fields: withAliases
      ? { title: titleField, body: bodyField, blockAliases: aliasesField }
      : { title: titleField, body: bodyField },
    fieldLayout: [{ kind: 'row', fields: ['title'], tracks: [1] }],
    editorOwned: withAliases ? ['body', 'blockAliases'] : ['body'],
    capabilities: {
      readAny: { method: 'GET', path: `/admin/${name}/:id` },
      update: { method: 'PATCH', path: `/${name}/:id` },
    },
  })
  const schema: AdminSchema = {
    locales: { all: ['de', 'en'], primary: 'de', prefixPrimary: false },
    collections: [
      collection('plainPages', false),
      collection('aliasedPages', true),
      {
        ...collection('numberPages', false),
        fields: {
          title: titleField,
          body: bodyField,
          links: {
            type: 'repeater',
            required: false,
            unique: false,
            localized: false,
            options: {
              fields: {
                amount: { type: 'number', required: true, unique: false },
                inner: {
                  type: 'repeater',
                  required: false,
                  unique: false,
                  options: { fields: { amount: { type: 'number', required: true, unique: false } } },
                },
              },
            },
          },
        },
      },
      {
        ...collection('listPages', false),
        fields: {
          title: titleField,
          body: bodyField,
          links: {
            type: 'repeater',
            required: false,
            unique: false,
            localized: true,
            options: { fields: { title: titleField } },
          },
        },
      },
      {
        ...collection('draftPages', false),
        workflow: { field: 'status', live: 'published', draft: 'draft' },
        fields: {
          title: titleField,
          body: bodyField,
          links: {
            type: 'repeater',
            required: false,
            unique: false,
            localized: true,
            options: { fields: { title: titleField } },
          },
          status: {
            type: 'choice',
            required: true,
            unique: false,
            localized: true,
            options: {
              choices: [
                { value: 'draft', label: 'draft' },
                { value: 'published', label: 'published' },
              ],
            },
          },
        },
      },
    ],
    features: [],
    capabilities: {},
  }
  return { schema }
})

vi.mock('#kestrel/blocks', async (importOriginal) => {
  const own = await importOriginal<{ blockDefinitions: unknown[] }>()
  const text = (label: string, options = {}) => ({ type: 'text', required: false, unique: false, label, options })
  return {
    ...own,
    blockDefinitions: [
      ...own.blockDefinitions,
      {
        name: 'bounded',
        label: 'Bounded',
        fields: { heading: text('Heading'), teaser: text('Teaser', { minLength: 3 }) },
      },
    ],
  }
})

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

function storedPage(extra: Record<string, unknown> = {}): Document {
  return {
    id: 'p1',
    title: 'Startseite',
    body: [{ id: 'b1', type: 'hero', props: { heading: 'Willkommen' } }],
    createdAt: 0,
    updatedAt: 0,
    _translations: { de: true },
    ...extra,
  }
}

type BlocksForm = ReturnType<typeof useEditForm>
type BlocksTree = ReturnType<typeof useBlockTree>

async function mountBlocksForm(
  collection: string,
): Promise<{ form: BlocksForm; tree: BlocksTree; aliasable: boolean }> {
  let mounted: { form: BlocksForm; tree: BlocksTree; aliasable: boolean } | null = null
  const Host = defineComponent({
    async setup() {
      const form = useEditForm({ collection, id: 'p1' })
      await form.ready
      const key = form.blocksField.value
      const content = computed<unknown[]>({
        get: () => boundaryCast<unknown[] | undefined>(form.values[key], 'json') ?? [],
        set: (v) => form.setField(key, v),
      })
      const aliases = useBlockAliases({
        fields: form.fields.value,
        values: form.values,
        locale: form.locale,
        setField: form.setField,
      })
      const byName = computed(() => Object.fromEntries(useBlocks().blocks.value.map((b) => [b.name, b])))
      const tree = useBlockTree(
        content,
        byName,
        undefined,
        (v, coalesceAs) => form.setField(key, v, coalesceAs),
        aliases?.aliases,
        aliases?.setAliases,
      )
      mounted = { form, tree, aliasable: aliases !== null }
      return () => h('div')
    },
  })
  await mountSuspended(Host)
  if (!mounted) throw new Error('blocks form did not mount')
  return mounted
}

function recordPatches(collection: string, stored: () => Document): Record<string, unknown>[] {
  const bodies: Record<string, unknown>[] = []
  unregisterAll.push(
    registerEndpoint(`/api/${collection}/p1`, {
      method: 'PATCH',
      handler: async (event) => {
        const body = boundaryCast<Record<string, unknown>>(await readBody(event), 'json')
        bodies.push(body)
        return { ...stored(), ...body }
      },
    }),
  )
  return bodies
}

const unregisterAll: (() => void)[] = []

afterEach(() => {
  unregisterAll.splice(0).forEach((unregister) => unregister())
})

describe('a text typed and deleted again', () => {
  it('leaves the entry unchanged in a block, in a row and in the entry itself, where null is stored', async () => {
    unregisterAll.push(
      registerEndpoint('/api/admin/draftPages/p1', {
        method: 'GET',
        handler: () =>
          storedPage({
            status: 'draft',
            body: [
              { id: 'b1', type: 'hero', props: { heading: null } },
              { id: 'b2', type: 'hero' },
            ],
            links: [{ title: null }],
          }),
      }),
    )
    const patches = recordPatches('draftPages', () => storedPage())
    const { form, tree } = await mountBlocksForm('draftPages')
    const typed = [
      (text: string) => tree.setProp('b1', 'heading', text),
      (text: string) => tree.setProp('b2', 'heading', text),
      (text: string) => form.setField('links', [{ title: text }]),
    ]
    for (const type of typed) {
      type('H')
      expect(form.dirty.value).toBe(true)
      type('')
      expect(form.dirty.value).toBe(false)
    }
    form.setField('title', 'Haus')
    expect((await form.submit()).ok).toBe(true)
    expect(patches).toEqual([{ locale: 'de', title: 'Haus' }])
  })
})

describe('the blocks editor form without a blockAliases field', () => {
  it('is clean again after a block edit is saved, and never sends blockAliases', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/plainPages/p1', { method: 'GET', handler: () => storedPage() }))
    const patches = recordPatches('plainPages', () => storedPage())
    const { form, tree, aliasable } = await mountBlocksForm('plainPages')

    expect(aliasable).toBe(false)
    tree.setProp('b1', 'heading', 'Hallo')
    expect(form.dirty.value).toBe(true)

    const result = await form.submit()

    expect(result.ok).toBe(true)
    expect(patches).toEqual([{ locale: 'de', body: [{ id: 'b1', type: 'hero', props: { heading: 'Hallo' } }] }])
    expect(form.dirty.value).toBe(false)
    expect(form.canSave.value).toBe(false)
    expect(Object.keys(form.values).sort()).toEqual(['body', 'title'])
  })

  it('refuses a write to a field the collection does not serve', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/plainPages/p1', { method: 'GET', handler: () => storedPage() }))
    const { form } = await mountBlocksForm('plainPages')

    expect(() => form.setField('blockAliases', { de: {} })).toThrow(/"blockAliases"/)
    expect(form.values).not.toHaveProperty('blockAliases')
    expect(form.dirty.value).toBe(false)
  })
})

describe('the marks of a refused save in a block', () => {
  it('keeps the mark of a value still outside its bounds while another field of the block is edited, and drops it once corrected', async () => {
    const stored = () => storedPage({ body: [{ id: 'b1', type: 'bounded', props: { heading: 'Willkommen' } }] })
    unregisterAll.push(registerEndpoint('/api/admin/plainPages/p1', { method: 'GET', handler: stored }))
    const patches = recordPatches('plainPages', stored)
    const { form, tree } = await mountBlocksForm('plainPages')
    tree.setProp('b1', 'teaser', 'ab')
    expect((await form.submit()).ok).toBe(false)
    expect(patches).toEqual([])
    const marked = () => form.blockErrors.value.get('b1')?.map((mark) => mark.field)
    expect(marked()).toEqual(['teaser'])
    expect(plainText(form.formError.value)).toContain('Teaser')

    tree.setProp('b1', 'heading', 'Hallo')
    expect(marked()).toEqual(['teaser'])
    expect(form.limitPlaces.value.map((place) => place.place)).toEqual(['/body/0/props/teaser'])
    tree.setProp('b1', 'teaser', 'abc')
    expect(marked()).toBeUndefined()
    expect(form.limitPlaces.value).toEqual([])
  })
})

describe('the notice of a save the server refused, while the places are corrected', () => {
  const said = (form: BlocksForm) => plainText(form.formError.value)

  async function refused(collection: string, field: string, paths: string[], page: Record<string, unknown>) {
    unregisterAll.push(
      registerEndpoint(`/api/admin/${collection}/p1`, { method: 'GET', handler: () => storedPage(page) }),
    )
    unregisterAll.push(
      registerEndpoint(`/api/${collection}/p1`, {
        method: 'PATCH',
        handler: (event) => {
          setResponseStatus(event, 422)
          return {
            error: 'invalid',
            code: 'VALIDATION',
            retryable: false,
            step: `validate.check:${collection}.${field}`,
            details: { problems: paths.map((path) => ({ path, message: 'must NOT have more than 3 characters' })) },
          }
        },
      }),
    )
    const mounted = await mountBlocksForm(collection)
    mounted.form.setField('title', 'Neu')
    expect((await mounted.form.submit()).ok).toBe(false)
    return mounted
  }

  it('stays with the mark of the other property of the block, and goes with the last one', async () => {
    const { form, tree } = await refused('plainPages', 'body', ['/0/props/heading', '/0/props/teaser'], {
      body: [{ id: 'b1', type: 'bounded', props: { heading: 'Willkommen', teaser: 'Text' } }],
    })
    const marked = () => form.blockErrors.value.get('b1')?.map((mark) => mark.field)
    expect(marked()).toEqual(['heading', 'teaser'])
    expect(said(form)).toContain('Heading')

    tree.setProp('b1', 'heading', 'Hey')
    expect(marked()).toEqual(['teaser'])
    expect(said(form)).toContain('Teaser')
    expect(said(form)).not.toContain('Heading')

    form.setField('title', 'Neuer')
    form.undo()
    expect(said(form)).toContain('Teaser')

    tree.setProp('b1', 'teaser', 'Hey')
    expect(marked()).toBeUndefined()
    expect(form.formError.value).toBe('')
  })

  it('goes with the block that is taken out', async () => {
    const { form } = await refused('plainPages', 'body', ['/0/props/heading'], {
      body: [{ id: 'b1', type: 'bounded', props: { heading: 'Willkommen' } }],
    })
    form.setField('body', [])
    expect(form.blockErrors.value.size).toBe(0)
    expect(form.formError.value).toBe('')
  })

  it('names the row that is left where it now is after another one was deleted', async () => {
    const { form } = await refused('listPages', 'links', ['/0/title', '/2/title'], {
      body: [],
      links: [{ title: 'Start' }, { title: 'Weg' }, { title: 'Kontakt' }],
    })
    expect(said(form)).toContain('Row 1')
    expect(said(form)).toContain('Row 3')

    form.setField('links', [{ title: 'Weg' }, { title: 'Kontakt' }])
    expect(Object.keys(form.rowErrors.links ?? {})).toEqual(['1'])
    expect(said(form)).toContain('Row 2')
    expect(said(form)).not.toContain('Row 1')

    form.setField('links', [{ title: 'Weg' }])
    expect(form.rowErrors.links).toBeUndefined()
    expect(form.formError.value).toBe('')
  })
})

describe('the blocks editor form with a blockAliases field', () => {
  it("saves the current locale's aliases beside the body, keeps other locales' aliases, and is clean again", async () => {
    const stored = { blockAliases: { en: { x9: 'Intro' } } }
    unregisterAll.push(
      registerEndpoint('/api/admin/aliasedPages/p1', { method: 'GET', handler: () => storedPage(stored) }),
    )
    const patches = recordPatches('aliasedPages', () => storedPage(stored))
    const { form, tree, aliasable } = await mountBlocksForm('aliasedPages')

    expect(aliasable).toBe(true)
    tree.setAlias('b1', 'Teaser')
    tree.setProp('b1', 'heading', 'Hallo')

    const result = await form.submit()

    expect(result.ok).toBe(true)
    expect(patches).toHaveLength(1)
    expect(patches[0]).toMatchObject({
      body: [{ id: 'b1', type: 'hero', props: { heading: 'Hallo' } }],
      blockAliases: { en: { x9: 'Intro' }, de: { b1: 'Teaser' } },
    })
    expect(form.dirty.value).toBe(false)
    expect(tree.blocks.value[0]?.alias).toBe('Teaser')
  })

  it('is clean again when a block text is typed and deleted back to the stored text', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/aliasedPages/p1', { method: 'GET', handler: () => storedPage() }))
    const { form, tree } = await mountBlocksForm('aliasedPages')

    tree.setProp('b1', 'heading', 'Willkommen!')
    expect(form.dirty.value).toBe(true)
    tree.setProp('b1', 'heading', 'Willkommen')

    expect(form.dirty.value).toBe(false)
    expect(form.canSave.value).toBe(false)
  })
})

describe('the dirty state of the blocks editor form across undo, redo and save', () => {
  it('is dirty after an edit, clean after undoing it, and dirty again after redoing it', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/plainPages/p1', { method: 'GET', handler: () => storedPage() }))
    const { form, tree } = await mountBlocksForm('plainPages')

    tree.setProp('b1', 'heading', 'Hallo')
    expect(form.dirty.value).toBe(true)

    form.undo()
    expect(form.values.body).toEqual([{ id: 'b1', type: 'hero', props: { heading: 'Willkommen' } }])
    expect(form.dirty.value).toBe(false)
    expect(form.canSave.value).toBe(false)

    form.redo()
    expect(form.values.body).toEqual([{ id: 'b1', type: 'hero', props: { heading: 'Hallo' } }])
    expect(form.dirty.value).toBe(true)
  })

  it('is dirty when a prop that is not stored is emptied, and undo and redo keep the two states apart', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/plainPages/p1', { method: 'GET', handler: () => storedPage() }))
    const patches = recordPatches('plainPages', () => storedPage())
    const { form, tree } = await mountBlocksForm('plainPages')

    tree.setProp('b1', 'accent', null)
    expect(form.dirty.value).toBe(true)
    form.undo()
    expect(form.values.body).toEqual([{ id: 'b1', type: 'hero', props: { heading: 'Willkommen' } }])
    expect(form.dirty.value).toBe(false)
    form.redo()
    expect(form.values.body).toEqual([{ id: 'b1', type: 'hero', props: { heading: 'Willkommen', accent: null } }])

    expect((await form.submit()).ok).toBe(true)
    expect(patches.map((body) => body.body)).toEqual([
      [{ id: 'b1', type: 'hero', props: { heading: 'Willkommen', accent: null } }],
    ])
  })

  it('is clean after undoing edits of two fields back to the stored state, and dirty while one is left', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/plainPages/p1', { method: 'GET', handler: () => storedPage() }))
    const { form, tree } = await mountBlocksForm('plainPages')

    form.setField('title', 'Neuer Titel')
    tree.setProp('b1', 'heading', 'Hallo')

    form.undo()
    expect(form.values.title).toBe('Neuer Titel')
    expect(form.dirty.value).toBe(true)

    form.undo()
    expect(form.values.title).toBe('Startseite')
    expect(form.dirty.value).toBe(false)
  })

  it('takes the saved state as clean, and is clean again when an edit after the save is undone', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/plainPages/p1', { method: 'GET', handler: () => storedPage() }))
    recordPatches('plainPages', () => storedPage())
    const { form, tree } = await mountBlocksForm('plainPages')

    tree.setProp('b1', 'heading', 'Hallo')
    expect((await form.submit()).ok).toBe(true)
    expect(form.dirty.value).toBe(false)
    expect(form.canUndo.value).toBe(false)

    tree.setProp('b1', 'heading', 'Hallo!')
    expect(form.dirty.value).toBe(true)
    form.undo()
    expect(form.dirty.value).toBe(false)
  })

  it('is clean when a field is set to its stored value, and dirty once it differs', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/plainPages/p1', { method: 'GET', handler: () => storedPage() }))
    const { form } = await mountBlocksForm('plainPages')

    form.setField('title', 'Startseite')
    expect(form.dirty.value).toBe(false)
    form.setField('title', 'Andere Seite')
    expect(form.dirty.value).toBe(true)
  })
})

describe('the blocks editor form after a save conflict', () => {
  const hero = (id: string, heading: string) => ({ id, type: 'hero', props: { heading } })

  function server(initial: Document) {
    let current = initial
    const patches: Record<string, unknown>[] = []
    unregisterAll.push(registerEndpoint('/api/admin/plainPages/p1', { method: 'GET', handler: () => current }))
    unregisterAll.push(
      registerEndpoint('/api/plainPages/p1', {
        method: 'PATCH',
        handler: async (event) => {
          const body = boundaryCast<Record<string, unknown>>(await readBody(event), 'json')
          patches.push(body)
          if (Number(getQuery(event).expectedUpdatedAt) !== current.updatedAt) {
            setResponseStatus(event, 409)
            return {
              error: 'stale',
              code: 'CONFLICT',
              retryable: false,
              details: { reason: 'stale', updatedAt: current.updatedAt },
            }
          }
          current = { ...current, ...body, updatedAt: Number(current.updatedAt) + 1 }
          return current
        },
      }),
    )
    return {
      patches,
      store: (body: unknown[]) => {
        current = { ...current, body, updatedAt: Number(current.updatedAt) + 10 }
      },
      current: () => current,
    }
  }

  it('keeps the chosen block when the save after the choice meets yet another stored change, and merges that change', async () => {
    const backend = server(storedPage({ body: [hero('b1', 'Eins'), hero('b2', 'Zwei')] }))
    const { form, tree } = await mountBlocksForm('plainPages')
    backend.store([hero('b1', 'Eins von dort'), hero('b2', 'Zwei')])

    tree.setProp('b1', 'heading', 'Eins von hier')
    expect((await form.submit()).ok).toBe(false)
    const open = form.conflict.value
    if (open?.kind !== 'overlap' || !open.blockChoices) throw new Error('expected a block choice')
    expect(open.blockChoices.conflicts.map((entry) => entry.id)).toEqual(['b1'])

    backend.store([hero('b1', 'Eins von dort'), hero('b2', 'Zwei von dort')])
    const result = await form.resolveOverlap([], ['b1'])

    expect(result.ok).toBe(true)
    expect(form.conflict.value).toBeNull()
    expect(backend.current().body).toEqual([hero('b1', 'Eins von hier'), hero('b2', 'Zwei von dort')])
  })

  it('saves a prop emptied here together with the block changed there, though the prop has a default and was not stored', async () => {
    const backend = server(storedPage({ body: [hero('b1', 'Eins'), hero('b2', 'Zwei')] }))
    const { form, tree } = await mountBlocksForm('plainPages')
    backend.store([hero('b1', 'Eins'), hero('b2', 'Zwei von dort')])

    tree.setProp('b1', 'accent', null)
    expect((await form.submit()).ok).toBe(true)

    expect(form.conflict.value).toBeNull()
    expect(backend.current().body).toEqual([
      { id: 'b1', type: 'hero', props: { heading: 'Eins', accent: null } },
      hero('b2', 'Zwei von dort'),
    ])
  })

  it('asks when a prop emptied here got a value there', async () => {
    const backend = server(storedPage({ body: [hero('b1', 'Eins')] }))
    const { form, tree } = await mountBlocksForm('plainPages')
    backend.store([{ id: 'b1', type: 'hero', props: { heading: 'Eins', accent: '#aa0000' } }])

    tree.setProp('b1', 'accent', null)
    expect((await form.submit()).ok).toBe(false)

    const open = form.conflict.value
    if (open?.kind !== 'overlap' || !open.blockChoices) throw new Error('expected a block choice')
    expect(open.blockChoices.conflicts.map((entry) => [entry.id, entry.props])).toEqual([['b1', ['accent']]])
  })

  it('marks the blocks kept against a deletion after the save, until the next save', async () => {
    const backend = server(storedPage({ body: [hero('b1', 'Eins'), hero('b2', 'Zwei')] }))
    const { form, tree } = await mountBlocksForm('plainPages')
    backend.store([hero('b1', 'Eins')])

    tree.setProp('b2', 'heading', 'Zwei bearbeitet')
    expect((await form.submit()).ok).toBe(false)
    expect((await form.resolveOverlap([], [])).ok).toBe(true)
    expect(backend.current().body).toEqual([hero('b1', 'Eins'), hero('b2', 'Zwei bearbeitet')])
    expect([...form.keptBlocks.value]).toEqual([['b2', 'edited']])

    tree.setProp('b1', 'heading', 'Eins neu')
    expect((await form.submit()).ok).toBe(true)
    expect(form.keptBlocks.value.size).toBe(0)
  })

  it('keeps the marks when the save after the choice meets another stored change it merges', async () => {
    const backend = server(storedPage({ body: [hero('b1', 'Eins'), hero('b2', 'Zwei')] }))
    const { form, tree } = await mountBlocksForm('plainPages')
    backend.store([hero('b1', 'Eins')])

    tree.setProp('b2', 'heading', 'Zwei bearbeitet')
    expect((await form.submit()).ok).toBe(false)
    backend.store([hero('b1', 'Eins von dort')])
    expect((await form.resolveOverlap([], [])).ok).toBe(true)

    expect(backend.current().body).toEqual([hero('b1', 'Eins von dort'), hero('b2', 'Zwei bearbeitet')])
    expect([...form.keptBlocks.value]).toEqual([['b2', 'edited']])
  })

  it('drops the marks when the saved version is loaded over a later conflict', async () => {
    const backend = server(storedPage({ body: [hero('b1', 'Eins'), hero('b2', 'Zwei')] }))
    const { form, tree } = await mountBlocksForm('plainPages')
    backend.store([hero('b1', 'Eins')])
    tree.setProp('b2', 'heading', 'Zwei bearbeitet')
    await form.submit()
    await form.resolveOverlap([], [])
    expect(form.keptBlocks.value.size).toBe(1)

    backend.store([hero('b1', 'Eins von dort'), hero('b2', 'Zwei bearbeitet')])
    tree.setProp('b1', 'heading', 'Eins neu')
    expect((await form.submit()).ok).toBe(false)
    expect(form.conflict.value).toMatchObject({ kind: 'overlap', blockChoices: { conflicts: [{ id: 'b1' }] } })
    form.takeStored()

    expect(form.keptBlocks.value.size).toBe(0)
  })
})

describe('the row marks of a refused save', () => {
  it('stay with the rows that still miss something while one of them is filled', async () => {
    registerEndpoint('/api/admin/listPages/p1', {
      method: 'GET',
      handler: () => storedPage({ body: [], links: [{ title: '' }, { title: '' }] }),
    })
    const { form } = await mountBlocksForm('listPages')

    expect((await form.submit()).ok).toBe(false)
    const marks = form.rowErrors.links
    expect(Object.keys(marks ?? {})).toEqual(['0', '1'])
    expect(form.errors.links).toBeFalsy()

    form.setField('links', [{ title: 'Kontakt' }, { title: '' }])

    expect(form.rowErrors.links).toBe(marks)
    expect(Object.keys(marks ?? {})).toEqual(['1'])

    form.setField('links', [{ title: 'Kontakt' }, { title: 'Start' }])
    expect(form.rowErrors.links).toBeUndefined()
  })
})

describe('the notice of a save refused for empty required fields', () => {
  async function refused() {
    registerEndpoint('/api/admin/listPages/p1', {
      method: 'GET',
      handler: () => storedPage({ body: [], links: [{ title: 'Start' }, { title: '' }] }),
    })
    const { form } = await mountBlocksForm('listPages')
    form.setField('title', '')
    expect((await form.submit()).ok).toBe(false)
    return form
  }
  const said = (form: BlocksForm) => plainText(form.formError.value)

  it('stays while something is empty, names only that and goes with the last place', async () => {
    const form = await refused()
    expect(said(form)).toContain('Title')
    expect(said(form)).toContain('Row 2')

    form.setField('title', 'F')
    expect(said(form)).toContain('Row 2')
    expect(said(form)).not.toContain('Title,')

    form.setField('links', [{ title: 'Start' }, { title: 'Mehr' }])
    expect(form.formError.value).toBe('')
  })

  it('drops the gap marks of a block that is hidden, also where no notice is held', async () => {
    registerEndpoint('/api/admin/listPages/p1', {
      method: 'GET',
      handler: () => storedPage({ body: [{ id: 'b1', type: 'hero', props: { heading: '' } }], links: [] }),
    })
    const { form } = await mountBlocksForm('listPages')
    form.markInvalid('title', Symbol('title'), true)
    expect((await form.submit()).ok).toBe(false)
    expect(form.blockErrors.value.has('b1')).toBe(true)

    form.setField('body', [{ id: 'b1', type: 'hero', hidden: true, props: { heading: '' } }], 'content:hidden:b1')

    expect(form.blockErrors.value.has('b1')).toBe(false)
  })

  it('marks the row that is empty after a removal is undone', async () => {
    const form = await refused()
    form.setField('links', [{ title: '' }])
    expect(Object.keys(form.rowErrors.links ?? {})).toEqual(['0'])

    form.undo()
    expect(Object.keys(form.rowErrors.links ?? {})).toEqual(['1'])
    expect(said(form)).toContain('Row 2')
  })
})

describe('the save of a draft with empty required fields', () => {
  it('goes through, writes an emptied text as an empty one and marks the rows quietly', async () => {
    registerEndpoint('/api/admin/draftPages/p1', {
      method: 'GET',
      handler: () => storedPage({ body: [], status: 'draft', links: [{ title: 'Start' }] }),
    })
    const bodies = recordPatches('draftPages', () => storedPage({ body: [], status: 'draft' }))
    const { form } = await mountBlocksForm('draftPages')
    form.setField('title', '')
    form.setField('links', [{ title: '' }])
    expect(form.quiet.value.rows).toEqual({})

    expect((await form.submit()).ok).toBe(true)

    expect(bodies[0]?.title).toBe('')
    expect(form.formError.value).toBe('')
    expect(form.rowErrors.links).toBeUndefined()
    expect(Object.keys(form.quiet.value.rows.links ?? {})).toEqual(['0'])

    form.setField('links', [{ title: 'Start' }])
    expect(form.quiet.value.rows).toEqual({})
  })
})

describe('the notice of a refused save and a held number in a row', () => {
  type Row = { amount: number | null; inner?: { amount: number | null }[] }

  const Rows: Component = FieldRepeater

  async function mountNumbers(links: () => Row[]) {
    let updatedAt = 1
    unregisterAll.push(
      registerEndpoint('/api/admin/numberPages/p1', {
        method: 'GET',
        handler: () => storedPage({ links: links(), updatedAt: updatedAt++ }),
      }),
    )
    let mounted: BlocksForm | null = null
    const Host = defineComponent({
      async setup() {
        const form = useEditForm({ collection: 'numberPages', id: 'p1' })
        provide(rowMemoryKey, form.rowMemory)
        provide(
          editorFormContextKey,
          boundaryCast<EditorFormContext>({ markInvalid: form.markInvalid, kept: form.kept }, 'host'),
        )
        await form.ready
        mounted = form
        return () =>
          h(Rows, {
            field: boundaryCast<FieldDef>({ ...form.fields.value.links, label: 'Links' }, 'json'),
            name: 'Links',
            fieldKey: 'links',
            locale: 'de',
            modelValue: form.values.links,
            'onUpdate:modelValue': (next: unknown) => form.setField('links', next),
          })
      },
    })
    const wrapper = await mountSuspended(Host, { attachTo: document.body })
    unregisterAll.push(() => wrapper.unmount())
    if (!mounted) throw new Error('number form did not mount')
    return boundaryCast<BlocksForm>(mounted, 'host')
  }

  async function enter(text: string, at = 0) {
    const input = [...document.body.querySelectorAll<HTMLInputElement>('input[role="spinbutton"]')][at]!
    input.value = text
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await nextTick()
    input.dispatchEvent(new FocusEvent('blur'))
    await nextTick()
  }

  const said = (form: BlocksForm) => plainText(form.formError.value)
  const count = (text: string, part: string) => text.split(part).length - 1

  it('names one cause for a required row field, the held text', async () => {
    const form = await mountNumbers(() => [{ amount: null }])
    await enter('abc')
    await form.submit()

    expect(count(said(form), 'Not a readable number.')).toBe(1)
    expect(said(form)).not.toContain('required')
  })

  it('names one cause for a required field in a nested row', async () => {
    const form = await mountNumbers(() => [{ amount: 1, inner: [{ amount: null }] }])
    await enter('abc', 1)
    await form.submit()

    expect(count(said(form), 'Not a readable number.')).toBe(1)
    expect(said(form)).not.toContain('required')
  })

  it('lists held numbers with the other places in the order of the form, each with its cause, and a shared way out once', async () => {
    const form = await mountNumbers(() => [{ amount: 1 }, { amount: 2 }])
    await enter('abc', 1)
    await enter('12345678901234567890', 0)
    form.setField('title', '')
    await form.submit()

    const unreadable = en['numberInput.unreadable']
    expect(form.formError.value).toMatchObject({
      message: `${en['editor.notSaved']} ${en['editor.invalidFields_other']}`,
      lines: [
        `Title: ${en['validation.required']}`,
        `Links › Row 1 › Amount: ${en['numberInput.tooLarge']}`,
        `Links › Row 2 › Amount: ${unreadable}`,
      ],
      places: [{ pointer: '/title' }, { pointer: '/links/0/amount' }, { pointer: '/links/1/amount' }],
      fix: en['editor.invalidFields.fix'],
    })

    form.setField('title', 'Neu')
    await enter('x', 0)
    await form.submit()
    expect(form.formError.value).toMatchObject({
      lines: [`Links › Row 1 › Amount: ${unreadable}`, `Links › Row 2 › Amount: ${unreadable}`],
      fix: en['numberInput.unreadable.fix'],
    })

    await enter('12345678901234567890', 0)
    expect(form.formError.value).toMatchObject({
      lines: [`Links › Row 1 › Amount: ${en['numberInput.tooLarge']}`, `Links › Row 2 › Amount: ${unreadable}`],
      fix: en['editor.invalidFields.fix'],
    })
  })

  it('says the same as the refused save, without leading to the places, before the page is taken offline', async () => {
    const form = await mountNumbers(() => [{ amount: 1 }, { amount: 2 }])
    await enter('abc', 1)
    form.setField('title', '')
    await form.submit()

    expect(form.takeRefusal()).toEqual({
      tone: 'warning',
      text: {
        message: `${en['editor.notSaved']} ${en['editor.invalidFields_other']}`,
        lines: [`Title: ${en['validation.required']}`, `Links › Row 2 › Amount: ${en['numberInput.unreadable']}`],
        places: [{ label: 'Title' }, { label: 'Links › Row 2 › Amount' }],
        fix: en['editor.invalidFields.fix'],
      },
    })
    expect(form.formError.value).toBe('')
  })

  it('names the held text where the server refuses the same place', async () => {
    let answer: () => void = () => {}
    const asked = new Promise<void>((resolve) => {
      answer = resolve
    })
    const patched = vi.fn()
    unregisterAll.push(
      registerEndpoint('/api/numberPages/p1', {
        method: 'PATCH',
        handler: async (event) => {
          patched()
          await asked
          setResponseStatus(event, 422)
          return {
            error: 'invalid',
            code: 'VALIDATION',
            retryable: false,
            step: 'validate.check:numberPages.links',
            details: { problems: [{ path: '/0/amount', message: 'must be <= 3' }] },
          }
        },
      }),
    )
    const form = await mountNumbers(() => [{ amount: 5 }])
    form.setField('title', 'Neu')
    const saved = form.submit()
    await vi.waitFor(() => expect(patched).toHaveBeenCalled())
    await enter('abc')
    answer()
    await saved

    expect(count(said(form), 'Not a readable number.')).toBe(1)
    expect(said(form)).not.toContain('3')
  })

  it('drops the text and the notice once another save changes the value underneath', async () => {
    let amount = 5
    const form = await mountNumbers(() => [{ amount }])
    await enter('abc')
    await form.submit()
    expect(said(form)).toContain('Not a readable number.')

    amount = 9
    await form.reload()
    await vi.waitFor(() =>
      expect(document.body.querySelector<HTMLInputElement>('input[role="spinbutton"]')!.value).toBe('9'),
    )

    expect(said(form)).not.toContain('Not a readable number.')
    expect(form.validateAll()).toBe(true)
  })
})
