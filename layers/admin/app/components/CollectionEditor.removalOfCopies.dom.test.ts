import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import type { Editor } from '@tiptap/vue-3'
import { readBody, setResponseStatus } from 'h3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, nextTick } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema, Document } from '#kestrel-admin/types/api'
import type { SerializedBlock, SerializedField } from '#kestrel-admin/types/kestrel'
import { answerQuestion, currentQuestion } from '#kestrel-admin/composables/useConfirmQuestion'
import type { BlockTreeCtx } from '../utils/block-tree'
import type { EditorExpose } from '../utils/editor-expose'
import BlockTree from './BlockTree.vue'
import CollectionEditor from './CollectionEditor.vue'
import RichtextToolbar from './ui/RichtextToolbar.vue'

const { schema, card } = vi.hoisted(() => {
  const field = (type: string, rest: Partial<SerializedField> = {}): SerializedField => ({ type, required: false, unique: false, localized: false, ...rest })
  const rows = (label: string) => field('repeater', { label, options: { fields: { text: field('richtext', { label: 'Row text' }) } } })
  const card: SerializedBlock = { name: 'card', label: 'Card', fields: { text: field('richtext', { label: 'Text' }), lines: rows('Lines') } }
  const kept: AdminSchema['collections'][number] = {
    name: 'kept', mode: 'multi', translatable: false, routed: false, published: false, hasSlug: false, seo: false, status: false, layoutField: false, nav: true, placement: 'rail',
    blocks: { enabled: true, publicReadsOmitHidden: true },
    editor: 'blocks',
    fields: { name: field('text', { label: 'Name' }), rows: rows('Rows'), body: field('json', { label: 'Body' }) },
    fieldLayout: [{ kind: 'row', fields: ['name'], tracks: [1] }, { kind: 'row', fields: ['rows'], tracks: [1] }],
    editorOwned: ['body'],
    capabilities: { readAny: { method: 'GET', path: '/admin/kept/:id' }, update: { method: 'PATCH', path: '/kept/:id' } },
  }
  const schema: AdminSchema = { locales: { all: ['de'], primary: 'de', prefixPrimary: false }, collections: [kept], features: [], capabilities: {} }
  return { schema, card }
})

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))
vi.mock('#kestrel/blocks', () => ({ blockDefinitions: [card] }))

const TABLE = '<table><tbody><tr><td>Mon</td><td>9</td></tr></tbody></table>'
const picture = (alt: string) => `<p><img src="/a.png" alt="${alt}"></p>`

const unregister: (() => void)[] = []
const mounted: { unmount: () => void }[] = []
let record: Document
let refuse: boolean

beforeEach(() => {
  window.matchMedia = (media: string) => ({
    matches: false, media, onchange: null,
    addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
  })
  refuse = false
  unregister.push(
    registerEndpoint('/api/admin/kept/e1', { method: 'GET', handler: () => record }),
    registerEndpoint('/api/kept/e1', {
      method: 'PATCH',
      handler: async (event) => {
        const body = boundaryCast<Record<string, unknown>>(await readBody(event), 'json')
        if (refuse) {
          setResponseStatus(event, 422)
          return { error: 'no', code: 'VALIDATION', details: { fields: [{ field: 'name', message: 'no' }] } }
        }
        record = { ...record, ...body, updatedAt: record.updatedAt + 1 }
        return record
      },
    }),
  )
})
afterEach(() => {
  answerQuestion(false)
  mounted.splice(0).forEach((wrapper) => wrapper.unmount())
  unregister.splice(0).forEach((off) => off())
  document.body.innerHTML = ''
  window.localStorage.clear()
})

type Texts = readonly string[]
const linesOf = (texts: Texts) => texts.map((text) => ({ text }))
const blockOf = (id: string, text: string, lines: Texts = []) => ({ id, type: 'card', props: { text, lines: linesOf(lines) } })

async function open(rows: Texts, body: ReturnType<typeof blockOf>[] = []) {
  record = { id: 'e1', name: 'One', rows: linesOf(rows), body, createdAt: 0, updatedAt: 1 }
  const wrapper = await mountSuspended(CollectionEditor, { props: { collection: 'kept', id: 'e1' }, attachTo: document.body })
  mounted.push(wrapper)
  await vi.waitFor(() => expect(wrapper.find('[data-field-key="rows"]').exists()).toBe(true))
  const exposed = boundaryCast<EditorExpose>(wrapper.vm, 'host')
  const settled = async () => { for (let i = 0; i < 6; i++) await nextTick() }
  const questions: string[] = []

  const editors = async (key: string): Promise<Editor[]> => {
    const field = wrapper.get(`[data-field-key="${key}"]`)
    await vi.waitFor(() => expect(field.findAll('.ProseMirror')).toHaveLength(field.findAll('.ui-richtext').length))
    return wrapper.findAllComponents(RichtextToolbar).filter((toolbar) => field.element.contains(boundaryCast<Element>(toolbar.element, 'host'))).map((toolbar) => boundaryCast<Editor>(toolbar.props('editor'), 'host'))
  }
  const press = async (key: string, action: 'duplicate' | 'remove', at: number) => {
    await wrapper.findAll(`[data-field-key="${key}"] .ui-repeater__${action}`)[at]?.trigger('click')
    await settled()
  }
  return {
    wrapper,
    exposed,
    settled,
    questions,
    editors,
    ops: () => boundaryCast<BlockTreeCtx>(wrapper.findComponent(BlockTree).props('ctx'), 'host').ops,
    duplicate: (key: string, at: number) => press(key, 'duplicate', at),
    remove: (key: string, at: number) => press(key, 'remove', at),
    write: async (key: string, at: number, text: string) => {
      (await editors(key))[at]?.commands.insertContentAt(1, text)
      await settled()
    },
    save: async (): Promise<boolean> => {
      let answer: boolean | undefined
      void exposed.save().then((saved) => { answer = saved })
      await vi.waitFor(() => {
        const question = currentQuestion()?.question
        if (question) {
          questions.push((question.warning ?? []).flatMap((part) => (typeof part === 'string' ? [] : part.map(({ name = '', text = '' }) => `${name}${text}`.replaceAll('\u00a0', ' ')))).join('\n'))
          answerQuestion(true)
        }
        expect(answer).toBeDefined()
      }, { interval: 2, timeout: 5000 })
      await settled()
      return answer === true
    },
  }
}

describe('CollectionEditor and copies, undone and repeated changes of texts it cannot keep', () => {
  it.each([
    ['a table', TABLE, 'Row 1 › Row text: 1 table.'],
    ['a picture without a word', picture(''), 'Row 1 › Row text: 1 image without alt text.'],
  ])('asks for %s in the copy of a deleted row', async (_name, text, named) => {
    const { duplicate, remove, write, save, questions } = await open([text, '<p>Gate</p>'])
    await duplicate('rows', 0)
    await remove('rows', 0)
    await write('rows', 0, 'x')
    expect(await save()).toBe(true)
    expect(questions).toEqual([expect.stringContaining(named)])
  })

  it('does not ask for a deleted row beside a new one with the same words', async () => {
    const { wrapper, remove, write, save, questions, settled } = await open([`<p>Gate</p>${picture('Harbour')}`, '<p>Quay</p>'])
    await remove('rows', 0)
    await wrapper.get('[data-field-key="rows"] .ui-repeater__add').trigger('click')
    await settled()
    await write('rows', 1, 'Gate')
    expect(await save()).toBe(true)
    expect(questions).toEqual([])
  })

  it.each(['duplicated', 'pasted'])('says at the text of a %s block what goes and asks for it once the block itself is deleted', async (way) => {
    const { wrapper, ops, write, save, questions, settled } = await open([], [blockOf('b1', picture(''), [picture('')]), blockOf('b2', '<p>Gate</p>')])
    if (way === 'duplicated') ops().duplicate('b1')
    else {
      ops().copy('b1')
      ops().pasteAfter('b1')
    }
    await vi.waitFor(() => expect(wrapper.findAll('[data-block-id]')).toHaveLength(3))
    ops().remove('b1')
    await settled()
    const copy = wrapper.findAll('[data-block-id]')[0]?.attributes('data-block-id') ?? ''
    ops().select(copy)
    await settled()
    await write('text', 0, 'x')
    await write('lines', 0, 'x')
    ops().select('b2')
    await settled()
    ops().select(copy)
    await vi.waitFor(() => expect(wrapper.find('[data-field-key="text"] .ui-richtext__loss').exists()).toBe(true))
    expect(await save()).toBe(true)
    expect(questions).toEqual([expect.stringContaining('Card (position 1) › Text: 1 image without alt text.')])
    expect(questions[0]).toContain('Row text: 1 image without alt text.')
  })

  it('asks for the same table in another row although the first one was agreed to and the save was refused', async () => {
    const { write, save, questions } = await open([TABLE, TABLE])
    await write('rows', 0, 'x')
    refuse = true
    expect(await save()).toBe(false)
    await write('rows', 1, 'y')
    expect(await save()).toBe(false)
    refuse = false
    expect(await save()).toBe(true)
    expect(questions).toEqual([expect.stringContaining('Row 1 › Row text: 1 table.'), expect.stringContaining('Row 2 › Row text: 1 table.')])
  })

  it('knows a row whose typing was undone, whatever words of a deleted row it is given afterwards', async () => {
    const { exposed, remove, write, save, questions, settled } = await open([picture('Harbour'), `<p>Gate</p>${TABLE}`])
    await write('rows', 0, 'x')
    exposed.undo()
    await settled()
    await remove('rows', 1)
    await write('rows', 0, 'Gate')
    expect(await save()).toBe(true)
    expect(questions).toEqual(['Rows › Row 1 › Row text: 1 image (“Harbour”).'])
  })
})
