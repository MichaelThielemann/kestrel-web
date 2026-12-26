import { mountSuspended, mockNuxtImport, registerEndpoint } from '@nuxt/test-utils/runtime'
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
  const cells = { title: field('text', { label: 'Title' }), target: field('link', { label: 'Target' }) }
  const rows = (label: string) => field('repeater', { label, options: { fields: cells } })
  const link = { type: 'object', properties: { type: {}, label: {}, url: {}, email: {}, tel: {}, collection: {}, id: {}, hash: {} }, additionalProperties: false }
  const rowsSchema = { type: 'array', items: { type: 'object', properties: { title: {}, target: link }, additionalProperties: false } }
  const card: SerializedBlock = { name: 'card', label: 'Card', fields: { text: field('text', { label: 'Text' }), note: field('richtext', { label: 'Note' }), cta: field('link', { label: 'Button' }), lines: rows('Lines') }, slots: ['main'] }
  const kept: AdminSchema['collections'][number] = {
    name: 'kept', mode: 'multi', translatable: false, routed: false, published: false, hasSlug: false, seo: false, status: false, layoutField: false, nav: true, placement: 'rail',
    blocks: { enabled: true },
    editor: 'blocks',
    fields: { name: field('text', { label: 'Name' }), rows: { ...rows('Rows'), schema: rowsSchema }, more: field('link', { label: 'More', schema: link }), body: field('json', { label: 'Body' }) },
    fieldLayout: [{ kind: 'row', fields: ['name'], tracks: [1] }, { kind: 'row', fields: ['rows'], tracks: [1] }, { kind: 'row', fields: ['more'], tracks: [1] }],
    editorOwned: ['body'],
    capabilities: { readAny: { method: 'GET', path: '/admin/kept/:id' }, update: { method: 'PATCH', path: '/kept/:id' } },
  }
  const viewed: typeof kept = { ...kept, name: 'viewed', capabilities: { readAny: { method: 'GET', path: '/admin/kept/:id' } } }
  const schema: AdminSchema = { locales: { all: ['de'], primary: 'de', prefixPrimary: false }, collections: [kept, viewed], features: [], capabilities: { listMedia: { method: 'GET', path: '/media' } } }
  return { schema, card }
})

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))
vi.mock('#kestrel/blocks', () => ({ blockDefinitions: [card] }))

const { PICTURE_ID } = vi.hoisted(() => ({ PICTURE_ID: '7c1a9e52-3b8d-4f60-a2c4-9d5e1f7b8a03' }))
const unregister: (() => void)[] = []
const mounted: { unmount: () => void }[] = []
let record: Document
let sent: Record<string, unknown>[]
let refuse: boolean

beforeEach(() => {
  window.matchMedia = (media: string) => ({
    matches: false, media, onchange: null,
    addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
  })
  sent = []
  refuse = false
  unregister.push(
    registerEndpoint('/api/media', { method: 'GET', handler: () => ({ items: [{ id: PICTURE_ID, filename: 'harbour.png' }], total: 1 }) }),
    registerEndpoint('/api/admin/kept/e1', { method: 'GET', handler: () => record }),
    registerEndpoint('/api/kept/e1', {
      method: 'PATCH',
      handler: async (event) => {
        const body = boundaryCast<Record<string, unknown>>(await readBody(event), 'json')
        sent.push(body)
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

const cardOf = (id: string, props: Record<string, unknown>, slots?: Record<string, unknown>) => ({ id, type: 'card', props: { text: id, ...props }, ...(slots ? { slots } : {}) })

async function open(values: { rows?: unknown[], body?: unknown[], more?: unknown }, collection = 'kept') {
  record = boundaryCast<Document>({ id: 'e1', name: 'One', rows: [], body: [], createdAt: 0, updatedAt: 1, ...values }, 'json')
  const wrapper = await mountSuspended(CollectionEditor, { props: { collection, id: 'e1' }, attachTo: document.body })
  mounted.push(wrapper)
  await vi.waitFor(() => expect(wrapper.find('[data-field-key="rows"]').exists()).toBe(true))
  const exposed = boundaryCast<EditorExpose>(wrapper.vm, 'host')
  const settled = async () => { for (let i = 0; i < 6; i++) await nextTick() }
  const questions: string[] = []
  return {
    wrapper,
    exposed,
    settled,
    questions,
    select: async (id: string | null) => {
      boundaryCast<BlockTreeCtx>(wrapper.findComponent(BlockTree).props('ctx'), 'host').ops.select(id)
      await settled()
    },
    type: async (key: string, value: string, at = 0) => {
      await wrapper.findAll(`[data-field-key="${key}"] input`)[at]?.setValue(value)
      await settled()
    },
    above: () => wrapper.findAll('.editor__limits').map((notice) => notice.text()).join(''),
    notices: () => wrapper.findAll('.ui-removal-notice').map((notice) => notice.text()),
    save: async (agree = true): Promise<boolean> => {
      let answer: boolean | undefined
      void exposed.save().then((saved) => { answer = saved })
      await vi.waitFor(() => {
        const question = currentQuestion()?.question
        if (question) {
          questions.push([question.text, ...(question.warning ?? []).flatMap((part) => (typeof part === 'string' ? [] : part.map(({ name = '', text = '' }) => `${name}${text}`.replaceAll('\u00a0', ' '))))].join('\n'))
          answerQuestion(agree)
        }
        expect(answer).toBeDefined()
      }, { interval: 2, timeout: 5000 })
      await settled()
      return answer === true
    },
  }
}

const GONE = 'There is no field for these values any more. The previous version cannot be restored afterwards.'
const GONE_ONE = 'There is no field for this value any more. The previous version cannot be restored afterwards.'
const PICTURE = '3f0c1f6e-0f52-4d0e-9f56-0a5b2f6f3a11'

describe('CollectionEditor and stored values without a field', () => {
  it('asks before a save takes a value out of a block, and keeps it when the person goes on editing', async () => {
    const { select, type, save, questions, exposed } = await open({ body: [cardOf('a', { subtitle: 'Opens at nine', size: 12 })] })
    await select('a')
    await type('text', 'Gate')
    expect(await save(false)).toBe(false)
    expect(sent).toEqual([])
    expect(questions).toEqual([`${GONE}\nCard (position 1): Subtitle “Opens at nine”, Size (12).`])
    expect(await save()).toBe(true)
    expect(sent).toEqual([{ body: [cardOf('a', { text: 'Gate' })] }])
    expect(exposed.dirty).toBe(false)
    expect(questions).toHaveLength(2)
  })

  it('asks nothing when the save does not send the blocks', async () => {
    const { type, save, questions } = await open({ body: [cardOf('a', { subtitle: 'Opens at nine' })] })
    await type('name', 'Two')
    expect(await save()).toBe(true)
    expect(questions).toEqual([])
    expect(sent).toEqual([{ name: 'Two' }])
  })

  it('asks for a value in a row of a block and of a field, and in a slot that is gone', async () => {
    const { select, type, save, questions } = await open({
      rows: [{ title: 'One', place: 'Quay' }],
      body: [cardOf('a', { lines: [{ title: 'Mon', hours: ['9', '17'] }] }, { main: [cardOf('b', { subtitle: 'Late' })], aside: [cardOf('c', {})] })],
    })
    await type('rows', 'Two')
    await select('a')
    await type('text', 'Gate')
    expect(await save()).toBe(true)
    expect(questions).toEqual([[GONE, 'Rows › Row 1: Place “Quay”.', 'Card (position 1): Aside (1 block).', 'Card (position 1) › Lines › Row 1: Hours (2 items).', 'Card (position 1) › Card (position 1): Subtitle “Late”.'].join('\n')])
    expect(sent).toEqual([{ rows: [{ title: 'Two' }], body: [cardOf('a', { text: 'Gate', lines: [{ title: 'Mon' }] }, { main: [cardOf('b', {})] })] }])
  })

  it('asks once for texts the editor cannot keep and values without a field together', async () => {
    const { select, wrapper, settled, save, questions } = await open({ body: [cardOf('a', { subtitle: 'Late', note: '<table><tbody><tr><td>Mon</td></tr></tbody></table>' })] })
    await select('a')
    await vi.waitFor(() => expect(wrapper.find('[data-field-key="note"] .ProseMirror').exists()).toBe(true))
    boundaryCast<Editor>(wrapper.get('[data-field-key="note"]').findComponent(RichtextToolbar).props('editor'), 'host').commands.insertContentAt(1, 'x')
    await settled()
    expect(await save()).toBe(true)
    expect(questions).toEqual(['There is no field for some of this content any more, and the editor cannot keep the rest. The previous version cannot be restored afterwards.\nCard (position 1) › Note: 1 table.\nCard (position 1): Subtitle “Late”.'])
  })

  it('does not ask again when the save after the answer was refused, but does once an undo brought the value back', async () => {
    const { select, type, save, questions, exposed, settled } = await open({ body: [cardOf('a', { subtitle: 'Late' })] })
    await select('a')
    await type('text', 'Gate')
    refuse = true
    expect(await save()).toBe(false)
    expect(await save()).toBe(false)
    expect(questions).toHaveLength(1)
    exposed.undo()
    await settled()
    expect(await save()).toBe(false)
    expect(questions).toHaveLength(2)
  })

  it('leaves a value without content out silently', async () => {
    const { select, type, save, questions } = await open({ body: [cardOf('a', { subtitle: '', tags: [], link: { label: '' } })] })
    await select('a')
    await type('text', 'Gate')
    expect(await save()).toBe(true)
    expect(questions).toEqual([])
    expect(sent).toEqual([{ body: [cardOf('a', { text: 'Gate' })] }])
  })

  it('shows the value at its block and lets the person remove it there, without a question afterwards', async () => {
    const { select, notices, above, wrapper, settled, save, questions } = await open({ body: [cardOf('a', { subtitle: 'Late' })] })
    expect(above()).toBe('Removed when you change the blocks and save, because there is no field for it any more:Card (position 1): Subtitle “Late”Fix: Enter or choose what you still need in another field before you save.')
    await select('a')
    expect(notices()).toEqual([expect.stringContaining('This value is removed when you change the blocks and save. The block no longer knows it.')])
    expect(notices()[0]).toContain('Late')
    await wrapper.get('.ui-hint-remove').trigger('click')
    await settled()
    expect(notices()).toEqual([])
    expect(above()).toBe('Saving no longer removes any value.')
    expect(document.activeElement?.className).toContain('block-fields__title')
    expect(wrapper.get('.block-fields .ui-live-status').text()).toBe('Subtitle removed.')
    expect(await save()).toBe(true)
    expect(questions).toEqual([])
    expect(sent).toEqual([{ body: [cardOf('a', {})] }])
  })

  it('removes the blocks of a slot that is gone at their block, and an undo brings them back', async () => {
    const body = [cardOf('a', {}, { main: [cardOf('b', {})], aside: [cardOf('c', {})] })]
    const { select, wrapper, settled, notices, exposed, save, questions } = await open({ body })
    await select('a')
    expect(wrapper.get('.ui-hint-remove').attributes('aria-label')).toBe('Remove Aside')
    await wrapper.get('.ui-hint-remove').trigger('click')
    await settled()
    expect(notices()).toEqual([])
    expect(wrapper.get('.block-fields .ui-live-status').text()).toBe('Aside removed.')
    exposed.undo()
    await settled()
    expect(exposed.dirty).toBe(false)
    expect(notices()).toHaveLength(1)
    await wrapper.get('.ui-hint-remove').trigger('click')
    await settled()
    expect(await save()).toBe(true)
    expect(questions).toEqual([])
    expect(sent).toEqual([{ body: [cardOf('a', {}, { main: [cardOf('b', {})] })] }])
  })

  it('names only the cause to a person who cannot change the entry', async () => {
    const { select, wrapper, above, notices } = await open({ rows: [{ title: 'One', place: 'Quay' }], body: [cardOf('a', { subtitle: 'Late' }), { id: 'g', type: 'banner', props: { text: 'Closed today' } }] }, 'viewed')
    const only = async (id: string | null) => {
      await select(id)
      expect(wrapper.findAll('.ui-hint-remove, .ui-removal-notice .fix-line, .block-tree__limit-icon')).toEqual([])
      return notices()
    }
    expect(above()).toBe('')
    expect(await only(null)).toEqual([expect.stringContaining('There is no field for this value any more.')])
    expect(await only('a')).toEqual([expect.stringContaining('The block no longer knows this value.')])
    expect(wrapper.get('.stray-values').text()).toContain('Late')
    expect(await only('g')).toEqual([expect.stringContaining('The website no longer knows the type of this block.')])
  })

  it('names what the value of a field holds beside what the field knows, keeps it while the field is edited and asks before it goes', async () => {
    const cta = { type: 'external', url: '/a', icon: 'arrow' }
    const { select, wrapper, settled, notices, above, save, questions } = await open({ body: [cardOf('a', { cta, lines: [{ title: 'Mon', target: { ...cta, icon: 'dot' } }] })], more: { ...cta, icon: 'plus' } })
    expect(above()).toContain('More: Icon “plus”Card (position 1) › Button: Icon “arrow”Card (position 1) › Lines › Row 1 › Target: Icon “dot”')
    await select('a')
    expect(notices()).toHaveLength(2)
    expect(wrapper.get('[data-field-key="cta"] .ui-removal-notice').text()).toContain('There is no field for it any more.')
    await wrapper.get('[data-field-key="cta"] input[inputmode="url"]').setValue('/b')
    await settled()
    expect(notices()).toHaveLength(2)
    expect(await save()).toBe(true)
    expect(questions).toEqual([[GONE, 'Card (position 1) › Button: Icon “arrow”.', 'Card (position 1) › Lines › Row 1 › Target: Icon “dot”.'].join('\n')])
    expect(sent).toEqual([{ body: [cardOf('a', { cta: { type: 'external', url: '/b' }, lines: [{ title: 'Mon', target: { type: 'external', url: '/a' } }] })] }])
  })

  it('takes a part of the value of a field out at the field and moves the focus into it', async () => {
    const { select, wrapper, settled, notices, exposed, save, questions } = await open({ more: { type: 'external', url: '/a', icon: 'arrow' } })
    await select(null)
    expect(notices()).toEqual([expect.stringContaining('This value is removed when you change “More” and save.')])
    await wrapper.get('[data-field-key="more"] .ui-hint-remove').trigger('click')
    await settled()
    expect(notices()).toEqual([])
    expect(wrapper.get('[data-field-key="more"] .ui-live-status').text()).toBe('Icon removed.')
    expect(document.activeElement?.closest('[data-field-key]')?.getAttribute('data-field-key')).toBe('more')
    exposed.undo()
    await settled()
    expect(notices()).toHaveLength(1)
    await wrapper.get('[data-field-key="more"] .ui-hint-remove').trigger('click')
    await settled()
    expect(await save()).toBe(true)
    expect(questions).toEqual([])
    expect(sent).toEqual([{ more: { type: 'external', url: '/a' } }])
  })

  it('names what a block holds beside its values, through a change of another block', async () => {
    const { select, type, notices, save, questions } = await open({ body: [{ ...cardOf('a', {}), width: 'wide' }, cardOf('b', {})] })
    await select('b')
    await type('text', 'Gate')
    await select('a')
    expect(notices()).toEqual([expect.stringContaining('This value is removed when you save. The block no longer knows it.')])
    expect(await save()).toBe(true)
    expect(questions).toEqual([`${GONE_ONE}\nCard (position 1): Width “wide”.`])
    expect(sent).toEqual([{ body: [cardOf('a', {}), cardOf('b', { text: 'Gate' })] }])
  })

  it('offers no copy of a file or entry it cannot name', async () => {
    const { select, wrapper } = await open({ body: [cardOf('a', { subtitle: 'Late', picture: '3f0c1f6e-0f52-4d0e-9f56-0a5b2f6f3a11' })] })
    await select('a')
    expect(wrapper.findAll('.stray-values__entry').map((entry) => [entry.get('.ui-copy-box__text').text(), entry.find('.ui-copy-box button').exists()])).toEqual([['Late', true], ['file or entry', false]])
  })

  it('removes a value in a row at the row and moves the focus to it', async () => {
    const { wrapper, settled, notices, save, questions } = await open({ rows: [{ title: 'One', place: 'Quay' }] })
    expect(notices()).toEqual([expect.stringContaining('This value is removed when you change “Rows” and save. There is no field for it any more.')])
    await wrapper.get('.ui-hint-remove').trigger('click')
    await settled()
    expect(document.activeElement?.className).toContain('ui-repeater__toggle')
    expect(await save()).toBe(true)
    expect(questions).toEqual([])
    expect(sent).toEqual([{ rows: [{ title: 'One' }] }])
  })

  it('names a block whose type is gone, saves other fields beside it and stops a save of the blocks before it is sent', async () => {
    const gone = { id: 'g', type: 'banner', props: { text: 'Closed today' } }
    const { wrapper, above, select, type, save, notices, questions } = await open({ body: [cardOf('a', {}), gone] })
    expect(above()).toContain('Changes to the blocks cannot be saved, because the website no longer knows the type of this block:Banner (position 2)')
    await select('g')
    expect(notices()).toEqual([expect.stringContaining('The blocks cannot be saved')])
    expect(wrapper.findAll('.block-tree__limit-icon').map((icon) => [icon.attributes('aria-label'), icon.element.closest('[data-block-id]')?.getAttribute('data-block-id')])).toEqual([['The website no longer knows the type of this block.', 'g']])
    expect(wrapper.get('.stray-values').text()).toContain('Closed today')
    expect(wrapper.find('.ui-hint-remove').exists()).toBe(false)
    await select(null)
    await type('name', 'Two')
    expect(await save()).toBe(true)
    const icons = () => ['limit', 'error'].map((kind) => wrapper.findAll(`.block-tree__${kind}-icon`).map((icon) => icon.element.closest('[data-block-id]')?.getAttribute('data-block-id')))
    expect(icons()).toEqual([['g'], []])
    await select('a')
    await type('text', 'Gate')
    expect(await save()).toBe(false)
    expect(document.activeElement?.textContent).toBe('Banner (position 2)')
    expect(icons()).toEqual([[], ['g']])
    expect(wrapper.get('.block-tree__error-icon').attributes('aria-label')).toBe('The website no longer knows the type of this block.')
    expect(wrapper.find('[data-field-key="text"]').exists()).toBe(true)
    expect(questions).toEqual([])
    expect(sent).toEqual([{ name: 'Two' }])
  })

  it('counts the values that go from two on', async () => {
    const { above } = await open({ body: [cardOf('a', { subtitle: 'Late', size: 12 })] })
    expect(above()).toContain('2 values are removed when you change the blocks and save, because there is no field for them any more:')
  })

  it('names a file by its name above the form and in the question', async () => {
    const { select, type, save, above, questions } = await open({ body: [cardOf('a', { picture: PICTURE_ID, other: PICTURE })] })
    await vi.waitFor(() => expect(above()).toContain('Picture (harbour.png), Other (file or entry)'))
    await select('a')
    await type('text', 'Gate')
    expect(await save()).toBe(true)
    expect(questions[0]).toContain('Picture (harbour.png), Other (file or entry).')
  })

  it('heads the notice at a link field with the label of the field', async () => {
    const { select, wrapper } = await open({ body: [cardOf('a', { cta: { type: 'external', url: '/a', icon: 'arrow' } })] })
    await select('a')
    expect(wrapper.get('[data-field-key="cta"] .ui-removal-notice').text()).toContain('About “Button”')
  })

  it('asks for one block of a type that is gone to be removed, and for several as named', async () => {
    const gone = (id: string) => ({ id, type: 'banner', props: { text: 'Closed' } })
    const one = await open({ body: [gone('g')] })
    expect(one.above()).toContain('Copy the content into other blocks, then remove this block.')
    mounted.splice(0).forEach((wrapper) => wrapper.unmount())
    const two = await open({ body: [gone('g'), gone('h')] })
    expect(two.above()).toContain('Copy the content into other blocks, then remove the ones named here.')
  })
})
