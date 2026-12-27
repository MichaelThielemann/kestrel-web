import { mountSuspended, mockNuxtImport, registerEndpoint } from '@nuxt/test-utils/runtime'
import type { Editor } from '@tiptap/vue-3'
import { getQuery, readBody, setResponseStatus } from 'h3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, nextTick } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema, Document } from '#kestrel-admin/types/api'
import type { SerializedBlock, SerializedField } from '#kestrel-admin/types/kestrel'
import { useAuth } from '#kestrel-admin/composables/useAuth'
import { answerQuestion, currentQuestion } from '#kestrel-admin/composables/useConfirmQuestion'
import { en } from '#kestrel-admin/i18n/en'
import type { BlockTreeCtx } from '../utils/block-tree'
import { draftKey, type DraftEntry, type DraftStore } from '../utils/draft-store'
import type { EditorExpose } from '../utils/editor-expose'
import BlockTree from './BlockTree.vue'
import CollectionEditor from './CollectionEditor.vue'
import RichtextToolbar from './ui/RichtextToolbar.vue'

const { schema, card } = vi.hoisted(() => {
  const field = (type: string, rest: Partial<SerializedField> = {}): SerializedField => ({
    type,
    required: false,
    unique: false,
    localized: false,
    ...rest,
  })
  const cells = { title: field('text', { label: 'Title' }), target: field('link', { label: 'Target' }) }
  const rows = (label: string) => field('repeater', { label, options: { fields: cells } })
  const link = {
    type: 'object',
    properties: { type: {}, label: {}, url: {}, email: {}, tel: {}, collection: {}, id: {}, hash: {} },
    additionalProperties: false,
  }
  const rowsSchema = {
    type: 'array',
    items: { type: 'object', properties: { title: {}, target: link }, additionalProperties: false },
  }
  const card: SerializedBlock = {
    name: 'card',
    label: 'Card',
    fields: {
      text: field('text', { label: 'Text' }),
      note: field('richtext', { label: 'Note' }),
      cta: field('link', { label: 'Button' }),
      lines: rows('Lines'),
    },
    slots: ['main'],
  }
  const kept: AdminSchema['collections'][number] = {
    name: 'kept',
    mode: 'multi',
    translatable: false,
    routed: false,
    published: false,
    hasSlug: false,
    seo: false,
    status: false,
    layoutField: false,
    nav: true,
    placement: 'rail',
    blocks: { enabled: true },
    editor: 'blocks',
    fields: {
      name: field('text', { label: 'Name' }),
      rows: { ...rows('Rows'), schema: rowsSchema },
      more: field('link', { label: 'More', schema: link }),
      body: field('json', { label: 'Body' }),
    },
    fieldLayout: [
      { kind: 'row', fields: ['name'], tracks: [1] },
      { kind: 'row', fields: ['rows'], tracks: [1] },
      { kind: 'row', fields: ['more'], tracks: [1] },
    ],
    editorOwned: ['body'],
    capabilities: {
      readAny: { method: 'GET', path: '/admin/kept/:id' },
      update: { method: 'PATCH', path: '/kept/:id' },
    },
  }
  const viewed: typeof kept = {
    ...kept,
    name: 'viewed',
    capabilities: { readAny: { method: 'GET', path: '/admin/kept/:id' } },
  }
  const schema: AdminSchema = {
    locales: { all: ['de'], primary: 'de', prefixPrimary: false },
    collections: [kept, viewed],
    features: [],
    capabilities: { listMedia: { method: 'GET', path: '/media' } },
  }
  return { schema, card }
})

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))
const drafts = vi.hoisted(() => new Map<string, DraftEntry>())
vi.mock('../utils/draft-store', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../utils/draft-store')>()),
  browserDraftStore: (): DraftStore => ({
    get: (key) => Promise.resolve(drafts.get(key)),
    put: (key, entry) => {
      drafts.set(key, entry)
      return Promise.resolve()
    },
    remove: (key) => {
      drafts.delete(key)
      return Promise.resolve()
    },
  }),
}))
vi.mock('#kestrel/blocks', () => ({ blockDefinitions: [card] }))

const { PICTURE_ID } = vi.hoisted(() => ({ PICTURE_ID: '7c1a9e52-3b8d-4f60-a2c4-9d5e1f7b8a03' }))
const unregister: (() => void)[] = []
const mounted: { unmount: () => void }[] = []
let record: Document
let sent: Record<string, unknown>[]
let warnings: string[][]
let fixes: (string | undefined)[]
let refuse: boolean
let agreed: unknown[]
let deletes: { total: number; unhidden: number; places?: { path: string; kind: string; name: string }[] } | null
let meanwhile: Record<string, unknown> | null

beforeEach(() => {
  window.matchMedia = (media: string) => ({
    matches: false,
    media,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })
  sent = []
  warnings = []
  fixes = []
  refuse = false
  agreed = []
  deletes = null
  meanwhile = null
  unregister.push(
    registerEndpoint('/api/media', {
      method: 'GET',
      handler: () => ({ items: [{ id: PICTURE_ID, filename: 'harbour.png' }], total: 1 }),
    }),
    registerEndpoint('/api/admin/kept/e1', { method: 'GET', handler: () => record }),
    registerEndpoint('/api/kept/e1', {
      method: 'PATCH',
      handler: async (event) => {
        const body = boundaryCast<Record<string, unknown>>(await readBody(event), 'json')
        sent.push(body)
        const { dropUndeclared } = getQuery(event)
        agreed.push(dropUndeclared)
        if (meanwhile !== null) {
          record = { ...record, ...meanwhile, updatedAt: record.updatedAt + 1 }
          meanwhile = null
          setResponseStatus(event, 409)
          return { error: 'no', code: 'CONFLICT', details: { reason: 'stale' } }
        }
        if (deletes && dropUndeclared !== String(deletes.total)) {
          setResponseStatus(event, 409)
          return { error: 'no', code: 'CONFLICT', details: { reason: 'undeclared', places: [], ...deletes } }
        }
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
  drafts.clear()
  useAuth().reset()
})

const cardOf = (id: string, props: Record<string, unknown>, slots?: Record<string, unknown>) => ({
  id,
  type: 'card',
  props: { text: id, ...props },
  ...(slots ? { slots } : {}),
})

async function open(values: { rows?: unknown[]; body?: unknown[]; more?: unknown }, collection = 'kept') {
  record = boundaryCast<Document>(
    { id: 'e1', name: 'One', rows: [], body: [], createdAt: 0, updatedAt: 1, ...values },
    'json',
  )
  const wrapper = await mountSuspended(CollectionEditor, { props: { collection, id: 'e1' }, attachTo: document.body })
  mounted.push(wrapper)
  await vi.waitFor(() => expect(wrapper.find('[data-field-key="rows"]').exists()).toBe(true))
  const exposed = boundaryCast<EditorExpose>(wrapper.vm, 'host')
  const settled = async () => {
    for (let i = 0; i < 6; i++) await nextTick()
  }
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
    above: () =>
      wrapper
        .findAll('.editor__limits')
        .map((notice) => notice.text())
        .join(''),
    notices: () => wrapper.findAll('.ui-removal-notice').map((notice) => notice.text()),
    error: () =>
      wrapper
        .findAll('.editor__error, .ui-alert--error')
        .map((notice) => notice.text())
        .join(''),
    save: async (agree: boolean | (() => boolean) = true): Promise<boolean> => {
      let answer: boolean | undefined
      void exposed.save().then((saved) => {
        answer = saved
      })
      await vi.waitFor(
        () => {
          const question = currentQuestion()?.question
          if (question) {
            fixes.push(question.fix)
            warnings.push((question.warning ?? []).filter((part) => typeof part === 'string'))
            questions.push(
              [
                question.text,
                ...(question.warning ?? []).flatMap((part) =>
                  typeof part === 'string'
                    ? []
                    : part.map(({ name = '', text = '' }) => `${name}${text}`.replaceAll('\u00a0', ' ')),
                ),
              ].join('\n'),
            )
            answerQuestion(typeof agree === 'boolean' ? agree : agree())
          }
          expect(answer).toBeDefined()
        },
        { interval: 2, timeout: 5000 },
      )
      await settled()
      return answer === true
    },
  }
}

const GONE = (n: number) =>
  `There is no field for ${n} values any more. The previous version cannot be restored afterwards.`
const GONE_ONE = 'There is no field for 1 value any more. The previous version cannot be restored afterwards.'
const PICTURE = '3f0c1f6e-0f52-4d0e-9f56-0a5b2f6f3a11'

describe('CollectionEditor and stored values without a field', () => {
  it('asks before a save takes a value out of a block, and keeps it when the person goes on editing', async () => {
    const { select, type, save, questions, exposed } = await open({
      body: [cardOf('a', { subtitle: 'Opens at nine', size: 12 })],
    })
    await select('a')
    await type('text', 'Gate')
    expect(await save(false)).toBe(false)
    expect(sent).toEqual([])
    expect(questions).toEqual([`${GONE(2)}\nCard (position 1): Subtitle “Opens at nine”, Size (12).`])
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
      body: [
        cardOf(
          'a',
          { lines: [{ title: 'Mon', hours: ['9', '17'] }] },
          { main: [cardOf('b', { subtitle: 'Late' })], aside: [cardOf('c', {})] },
        ),
      ],
    })
    await type('rows', 'Two')
    await select('a')
    await type('text', 'Gate')
    expect(await save()).toBe(true)
    expect(questions).toEqual([
      [
        GONE(4),
        'Rows › Row 1: Place “Quay”.',
        'Card (position 1): Aside (1 block).',
        'Card (position 1) › Lines › Row 1: Hours (2 items).',
        'Card (position 1) › Card (position 1): Subtitle “Late”.',
      ].join('\n'),
    ])
    expect(sent).toEqual([
      {
        rows: [{ title: 'Two' }],
        body: [cardOf('a', { text: 'Gate', lines: [{ title: 'Mon' }] }, { main: [cardOf('b', {})] })],
      },
    ])
  })

  it('asks about texts the editor cannot keep and about values without a field one after the other, so that a yes to the one is none to the other', async () => {
    const { select, wrapper, settled, save, questions } = await open({
      body: [cardOf('a', { subtitle: 'Late', note: '<table><tbody><tr><td>Mon</td></tr></tbody></table>' })],
    })
    await select('a')
    await vi.waitFor(() => expect(wrapper.find('[data-field-key="note"] .ProseMirror').exists()).toBe(true))
    boundaryCast<Editor>(
      wrapper.get('[data-field-key="note"]').findComponent(RichtextToolbar).props('editor'),
      'host',
    ).commands.insertContentAt(1, 'x')
    await settled()
    const text =
      'The editor cannot keep this content. The previous version cannot be restored afterwards.\nCard (position 1) › Note: 1 table.'
    const value = `${GONE_ONE}\nCard (position 1): Subtitle “Late”.`
    const answers = [true, false]
    expect(await save(() => answers.shift() ?? false)).toBe(false)
    expect(questions).toEqual([text, value])
    expect(sent).toEqual([])
    expect(await save()).toBe(true)
    expect(questions).toEqual([text, value, text, value])
  })

  it('asks again after a save that was refused, since the yes was given for that one alone', async () => {
    const { select, type, save, questions, exposed, settled } = await open({
      body: [cardOf('a', { subtitle: 'Late' })],
    })
    await select('a')
    await type('text', 'Gate')
    refuse = true
    expect(await save()).toBe(false)
    expect(await save()).toBe(false)
    expect(questions).toHaveLength(2)
    exposed.undo()
    await settled()
    expect(exposed.dirty).toBe(false)
  })

  it('asks before a save takes out what another person stored meanwhile, and keeps it on a no', async () => {
    const { select, type, save, questions, exposed } = await open({ body: [cardOf('a', {}), cardOf('b', {})] })
    await select('a')
    await type('text', 'Gate')
    meanwhile = { body: [cardOf('a', {}), cardOf('b', { subtitle: 'Late' })] }
    expect(await save(false)).toBe(false)
    expect(questions).toEqual([`${GONE_ONE}\nCard (position 2): Subtitle “Late”.`])
    expect(sent).toHaveLength(1)
    expect(exposed.dirty).toBe(true)
    expect(record.body).toEqual([cardOf('a', {}), cardOf('b', { subtitle: 'Late' })])

    expect(await save()).toBe(true)
    expect(questions).toHaveLength(2)
    expect(sent.at(-1)).toEqual({ body: [cardOf('a', { text: 'Gate' }), cardOf('b', {})] })
    expect(agreed).toEqual([undefined, '1'])
  })

  it('names values without content in the question too, since a save deletes them like the others', async () => {
    const { select, type, save, questions } = await open({
      body: [cardOf('a', { subtitle: '', tags: [], link: { label: '' } })],
    })
    await select('a')
    await type('text', 'Gate')
    expect(await save()).toBe(true)
    expect(questions).toEqual([`${GONE(3)}\nCard (position 1): Subtitle (empty), Tags (empty), Link (empty).`])
    expect(sent).toEqual([{ body: [cardOf('a', { text: 'Gate' })] }])
    expect(agreed).toEqual(['3'])
  })

  it('shows the value at its block, lets the person remove it there and says above the form that a save deletes it', async () => {
    const { select, notices, above, wrapper, settled, save, questions } = await open({
      body: [cardOf('a', { subtitle: 'Late' })],
    })
    expect(above()).toBe(
      'Removed when you change the blocks and save, because there is no field for it any more:Card (position 1): Subtitle “Late”Fix: Enter or choose what you still need in another field before you save.',
    )
    await select('a')
    expect(notices()).toEqual([
      expect.stringContaining(
        'This value is removed when you change the blocks and save. The block no longer knows it.',
      ),
    ])
    expect(notices()[0]).toContain('Late')
    await wrapper.get('.ui-hint-remove').trigger('click')
    await settled()
    expect(notices()).toEqual([])
    expect(above()).toBe(
      '1 stored value without a field is no longer in the form. It is removed when you save:Card (position 1): Subtitle “Late”Fix: Bring them back with “Undo”, or enter what you still need in another field before you save.',
    )
    expect(document.activeElement?.className).toContain('block-fields__title')
    expect(wrapper.get('.block-fields .ui-live-status').text()).toBe('Subtitle removed.')
    expect(await save()).toBe(true)
    expect(questions).toEqual([`${GONE_ONE}\nCard (position 1): Subtitle “Late”.`])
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
    expect(questions).toEqual([`${GONE_ONE}\nCard (position 1): Aside (1 block).`])
    expect(sent).toEqual([{ body: [cardOf('a', {}, { main: [cardOf('b', {})] })] }])
  })

  it('names only the cause to a person who cannot change the entry', async () => {
    const { select, wrapper, above, notices } = await open(
      {
        rows: [{ title: 'One', place: 'Quay' }],
        body: [cardOf('a', { subtitle: 'Late' }), { id: 'g', type: 'banner', props: { text: 'Closed today' } }],
      },
      'viewed',
    )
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
    const { select, wrapper, settled, notices, above, save, questions } = await open({
      body: [cardOf('a', { cta, lines: [{ title: 'Mon', target: { ...cta, icon: 'dot' } }] })],
      more: { ...cta, icon: 'plus' },
    })
    expect(above()).toContain(
      'More: Icon “plus”Card (position 1) › Button: Icon “arrow”Card (position 1) › Lines › Row 1 › Target: Icon “dot”',
    )
    await select('a')
    expect(notices()).toHaveLength(2)
    expect(wrapper.get('[data-field-key="cta"] .ui-removal-notice').text()).toContain(
      'There is no field for it any more.',
    )
    await wrapper.get('[data-field-key="cta"] input[inputmode="url"]').setValue('/b')
    await settled()
    expect(notices()).toHaveLength(2)
    expect(await save()).toBe(true)
    expect(questions).toEqual([
      [
        GONE(2),
        'Card (position 1) › Button: Icon “arrow”.',
        'Card (position 1) › Lines › Row 1 › Target: Icon “dot”.',
      ].join('\n'),
    ])
    expect(sent).toEqual([
      {
        body: [
          cardOf('a', {
            cta: { type: 'external', url: '/b' },
            lines: [{ title: 'Mon', target: { type: 'external', url: '/a' } }],
          }),
        ],
      },
    ])
  })

  it('takes a part of the value of a field out at the field and moves the focus into it', async () => {
    const { select, wrapper, settled, notices, exposed, save, questions } = await open({
      more: { type: 'external', url: '/a', icon: 'arrow' },
    })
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
    expect(questions).toEqual([`${GONE_ONE}\nMore: Icon “arrow”.`])
    expect(sent).toEqual([{ more: { type: 'external', url: '/a' } }])
  })

  it('names what a block holds beside its values, through a change of another block', async () => {
    const { select, type, notices, save, questions } = await open({
      body: [{ ...cardOf('a', {}), width: 'wide' }, cardOf('b', {})],
    })
    await select('b')
    await type('text', 'Gate')
    await select('a')
    expect(notices()).toEqual([
      expect.stringContaining('This value is removed when you save. The block no longer knows it.'),
    ])
    expect(await save()).toBe(true)
    expect(questions).toEqual([`${GONE_ONE}\nCard (position 1): Width “wide”.`])
    expect(sent).toEqual([{ body: [cardOf('a', {}), cardOf('b', { text: 'Gate' })] }])
  })

  it('offers no copy of a file or entry it cannot name', async () => {
    const { select, wrapper } = await open({
      body: [cardOf('a', { subtitle: 'Late', picture: '3f0c1f6e-0f52-4d0e-9f56-0a5b2f6f3a11' })],
    })
    await select('a')
    expect(
      wrapper
        .findAll('.stray-values__entry')
        .map((entry) => [entry.get('.ui-copy-box__text').text(), entry.find('.ui-copy-box button').exists()]),
    ).toEqual([
      ['Late', true],
      ['file or entry', false],
    ])
  })

  it('removes a value in a row at the row and moves the focus to it', async () => {
    const { wrapper, settled, notices, save, questions } = await open({ rows: [{ title: 'One', place: 'Quay' }] })
    expect(notices()).toEqual([
      expect.stringContaining(
        'This value is removed when you change “Rows” and save. There is no field for it any more.',
      ),
    ])
    await wrapper.get('.ui-hint-remove').trigger('click')
    await settled()
    expect(document.activeElement?.className).toContain('ui-repeater__toggle')
    expect(await save()).toBe(true)
    expect(questions).toEqual([`${GONE_ONE}\nRows › Row 1: Place “Quay”.`])
    expect(sent).toEqual([{ rows: [{ title: 'One' }] }])
  })

  it('names a block whose type is gone, saves other fields beside it and stops a save of the blocks before it is sent', async () => {
    const gone = { id: 'g', type: 'banner', props: { text: 'Closed today' } }
    const { wrapper, above, select, type, save, notices, questions } = await open({ body: [cardOf('a', {}), gone] })
    expect(above()).toContain(
      'Changes to the blocks cannot be saved, because the website no longer knows the type of this block:Banner (position 2)',
    )
    await select('g')
    expect(notices()).toEqual([expect.stringContaining('The blocks cannot be saved')])
    expect(
      wrapper
        .findAll('.block-tree__limit-icon')
        .map((icon) => [
          icon.attributes('aria-label'),
          icon.element.closest('[data-block-id]')?.getAttribute('data-block-id'),
        ]),
    ).toEqual([['The website no longer knows the type of this block.', 'g']])
    expect(wrapper.get('.stray-values').text()).toContain('Closed today')
    expect(wrapper.find('.ui-hint-remove').exists()).toBe(false)
    await select(null)
    await type('name', 'Two')
    expect(await save()).toBe(true)
    const icons = () =>
      ['limit', 'error'].map((kind) =>
        wrapper
          .findAll(`.block-tree__${kind}-icon`)
          .map((icon) => icon.element.closest('[data-block-id]')?.getAttribute('data-block-id')),
      )
    expect(icons()).toEqual([['g'], []])
    await select('a')
    await type('text', 'Gate')
    expect(await save()).toBe(false)
    expect(document.activeElement?.textContent).toBe('Banner (position 2)')
    expect(icons()).toEqual([[], ['g']])
    expect(wrapper.get('.block-tree__error-icon').attributes('aria-label')).toBe(
      'The website no longer knows the type of this block.',
    )
    expect(wrapper.find('[data-field-key="text"]').exists()).toBe(true)
    expect(questions).toEqual([])
    expect(sent).toEqual([{ name: 'Two' }])
  })

  it('counts the values that go from two on', async () => {
    const { above } = await open({ body: [cardOf('a', { subtitle: 'Late', size: 12 })] })
    expect(above()).toContain(
      '2 values are removed when you change the blocks and save, because there is no field for them any more:',
    )
  })

  it('names a file by its name above the form and in the question', async () => {
    const { select, type, save, above, questions } = await open({
      body: [cardOf('a', { picture: PICTURE_ID, other: PICTURE })],
    })
    await vi.waitFor(() => expect(above()).toContain('Picture (harbour.png), Other (file or entry)'))
    await select('a')
    await type('text', 'Gate')
    expect(await save()).toBe(true)
    expect(questions[0]).toContain('Picture (harbour.png), Other (file or entry).')
  })

  it('heads the notice at a link field with the label of the field', async () => {
    const { select, wrapper } = await open({
      body: [cardOf('a', { cta: { type: 'external', url: '/a', icon: 'arrow' } })],
    })
    await select('a')
    expect(wrapper.get('[data-field-key="cta"] .ui-removal-notice').text()).toContain('About “Button”')
  })

  it('says with the save how many parts it deletes, those without content and those removed by hand included, as the question named them', async () => {
    const { select, type, save, wrapper, settled, questions } = await open({
      body: [cardOf('a', { subtitle: 'Late', tags: [], link: { label: '' } }), cardOf('b', { size: 3 })],
    })
    await select('b')
    await wrapper.get('.ui-hint-remove').trigger('click')
    await settled()
    await select('a')
    await type('text', 'Gate')
    expect(await save()).toBe(true)
    await type('text', 'Pier')
    expect(await save()).toBe(true)
    expect(agreed).toEqual(['4', undefined])
    expect(questions).toEqual([
      `${GONE(4)}\nCard (position 1): Subtitle “Late”, Tags (empty), Link (empty).\nCard (position 2): Size (3).`,
    ])
  })

  it('says it for a block whose type is gone and that was removed by hand', async () => {
    const { select, save, wrapper, settled, questions } = await open({
      body: [cardOf('a', { subtitle: 'Late' }), { id: 'g', type: 'banner', props: { text: 'Closed today' } }],
    })
    boundaryCast<BlockTreeCtx>(wrapper.findComponent(BlockTree).props('ctx'), 'host').ops.remove('g')
    await settled()
    await select('a')
    expect(await save()).toBe(true)
    expect(questions).toEqual([
      `${GONE(2)}\nCard (position 1): Subtitle “Late”.\nBanner (position 2): the whole block.`,
    ])
    expect(agreed).toEqual(['2'])
  })

  it('asks with the number of the server where that counts otherwise, and sends the save again with it', async () => {
    const { select, type, save, questions, error } = await open({ body: [cardOf('a', { subtitle: 'Late' })] })
    await select('a')
    await type('text', 'Gate')
    deletes = { total: 3, unhidden: 1 }
    expect(await save()).toBe(true)
    expect(agreed).toEqual(['1', '3'])
    expect(questions).toHaveLength(2)
    expect(questions[1]).toBe(
      `What is stored is not what the question before named. There is no field for 3 values any more. 2 of them are not named here. The previous version cannot be restored afterwards.\nCard (position 1): Subtitle “Late”.`,
    )
    expect(warnings.at(-1)).toEqual(['Deleted when you save:', '1 hidden block is visible to visitors afterwards.'])
    expect(error()).toBe('')
  })

  it('keeps in the form what an earlier yes named until the save went through, and asks for it again after a no', async () => {
    const { select, type, save, questions, notices } = await open({ body: [cardOf('a', { subtitle: 'Late' })] })
    await select('a')
    await type('text', 'Gate')
    deletes = { total: 3, unhidden: 0 }
    const answers = [true, false]
    expect(await save(() => answers.shift() ?? false)).toBe(false)
    expect(notices()).toEqual([expect.stringContaining('Late')])
    expect(await save(false)).toBe(false)
    expect(questions).toHaveLength(3)
    expect(questions[2]).toBe(questions[0])
  })

  it('asks before the save about what a loaded version dropped', async () => {
    const { exposed, settled, save, questions } = await open({
      body: [cardOf('a', { subtitle: 'Late' }), cardOf('b', {})],
    })
    exposed.loadSnapshot({ body: [cardOf('a', { text: 'Gate' }), cardOf('b', {})] })
    await settled()
    deletes = { total: 1, unhidden: 0, places: [{ path: '/body/0/props/subtitle', kind: 'member', name: 'subtitle' }] }
    expect(await save()).toBe(true)
    expect(agreed).toEqual(['1'])
    expect(questions).toEqual([`${GONE_ONE}\nCard (position 1): Subtitle “Late”.`])
  })

  it('says how many parts go beside the ones the form knows, once the server counts more', async () => {
    const { exposed, settled, save, questions } = await open({
      body: [cardOf('a', { subtitle: 'Late' }), cardOf('b', { subtitle: 'Early' })],
    })
    exposed.loadSnapshot({ body: [cardOf('a', {}), cardOf('b', {})] })
    await settled()
    deletes = { total: 9, unhidden: 0, places: [{ path: '/body/0/props/subtitle', kind: 'member', name: 'subtitle' }] }
    const answers = [true, false]
    expect(await save(() => answers.shift() ?? false)).toBe(false)
    expect(warnings).toEqual([['Deleted when you save:'], ['Deleted when you save:']])
    expect(questions[1]).toContain('There is no field for 9 values any more. 7 of them are not named here.')
    expect(questions[1]).toContain('Card (position 1): Subtitle “Late”.\nCard (position 2): Subtitle “Early”.')
  })

  it('names what the server alone knows by its place, with the value where the entry holds it, and says how to keep only what it shows', async () => {
    const { select, type, save, questions } = await open({
      body: [cardOf('a', { subtitle: 'Late' }), { ...cardOf('b', {}), hidden: true }],
    })
    await select('a')
    await type('text', 'Gate')
    const [late, badge, hidden] = [
      { path: '/body/0/props/subtitle', kind: 'member', name: 'subtitle' },
      { path: '/body/0/props/badge', kind: 'member', name: 'badge' },
      { path: '/body/1/hidden', kind: 'member', name: 'hidden' },
    ]
    deletes = { total: 3, unhidden: 1, places: [late, badge, hidden] }
    expect(await save(() => questions.length < 2)).toBe(false)
    expect(questions[1]).toBe(
      `What is stored is not what the question before named. ${GONE(3)}\nCard (position 1): Subtitle “Late”, Badge (value not known here).\nCard (position 2): Hidden (Yes).`,
    )
    expect(fixes[1]).toBe(en['stray.fix'])

    await type('text', 'a')
    await select(null)
    await type('name', 'Two')
    deletes = { total: 1, unhidden: 0, places: [badge] }
    expect(await save(false)).toBe(false)
    expect(questions[2]).toBe(`${GONE_ONE}\nCard (position 1): Badge (value not known here).`)
    expect(fixes[2]).toBeUndefined()
  })

  it('says of a field the server cannot read that parts of it may go, and not that it has no field', async () => {
    const { type, save, questions } = await open({ body: [cardOf('a', {})] })
    await type('name', 'Two')
    deletes = { total: 1, unhidden: 0, places: [{ path: '/body', kind: 'value', name: 'body' }] }
    expect(await save()).toBe(true)
    expect(questions).toEqual([
      'The field “Body” is too large or nested too deeply to find all values there is no field for any more. The previous version cannot be restored afterwards.',
    ])
    expect(warnings).toEqual([['In “Body”, values not named here can go as well.']])
    expect(fixes).toEqual([en['ask.removal.unreadFix']])
    expect(agreed).toEqual([undefined, '1'])
  })

  it('names the parts it knows itself in a field the server cannot read', async () => {
    const { select, type, save, questions } = await open({ body: [cardOf('a', { subtitle: 'Late', size: 12 })] })
    await select('a')
    await type('text', 'Gate')
    deletes = { total: 1, unhidden: 0, places: [{ path: '/body', kind: 'value', name: 'body' }] }
    expect(await save()).toBe(true)
    expect(questions[1]).toBe(
      'There is no field for 2 values any more. The field “Body” is too large or nested too deeply to find all values there is no field for any more. The previous version cannot be restored afterwards.\nCard (position 1): Subtitle “Late”, Size (12).',
    )
    expect(fixes[1]).toBe(`${en['stray.fix']} ${en['ask.removal.unreadFix']}`)
    expect(agreed).toEqual(['2', '1'])
  })

  it('asks before the save about what a restored draft dropped, keeps it on a no and goes on naming it above the form', async () => {
    unregister.push(
      registerEndpoint('/api/login', {
        method: 'POST',
        handler: () => ({
          token: 'seeded-token',
          identity: { id: 'u1', claims: { username: 'ada', roles: ['admin'] } },
        }),
      }),
    )
    await useAuth().login('ada', 'secret')
    const stored = [cardOf('a', { subtitle: 'Late' })]
    drafts.set(draftKey('/', 'u1', 'kept', 'e1', 'de'), {
      values: { body: [cardOf('a', { text: 'Gate' })] },
      updatedAt: 1,
      savedAt: 1,
    })
    const { wrapper, settled, above, save, questions } = await open({ body: stored })
    await vi.waitFor(() => expect(wrapper.find('.editor-draft').exists()).toBe(true))
    await wrapper
      .get('.editor-draft')
      .findAll('button')
      .find((button) => button.text() === en['editor.draftRestore'])
      ?.trigger('click')
    await settled()
    expect(above()).not.toContain(en['stray.cleared'])

    deletes = { total: 1, unhidden: 0, places: [{ path: '/body/0/props/subtitle', kind: 'member', name: 'subtitle' }] }
    expect(await save(false)).toBe(false)
    expect(agreed).toEqual([])
    expect(questions).toEqual([`${GONE_ONE}\nCard (position 1): Subtitle “Late”.`])
    expect(record.body).toEqual(stored)
    expect(above()).toContain(
      '1 stored value without a field is no longer in the form. It is removed when you save:Card (position 1): Subtitle “Late”Fix: Bring them back with “Undo”',
    )
    expect(await save()).toBe(true)
    expect(agreed).toEqual(['1'])
  })

  it('leaves the entry unsaved and says nothing when the number of the server is not agreed to', async () => {
    const { type, save, questions, error, exposed } = await open({})
    await type('name', 'Two')
    deletes = { total: 1, unhidden: 0 }
    expect(await save(false)).toBe(false)
    expect(questions).toEqual([GONE_ONE])
    expect(agreed).toEqual([undefined])
    expect(error()).toBe('')
    expect(exposed.dirty).toBe(true)
  })

  it('asks for one block of a type that is gone to be removed, and for several as named', async () => {
    const gone = (id: string) => ({ id, type: 'banner', props: { text: 'Closed' } })
    const one = await open({ body: [gone('g')] })
    expect(one.above()).toContain('Copy the content into other blocks, then delete this block.')
    mounted.splice(0).forEach((wrapper) => wrapper.unmount())
    const two = await open({ body: [gone('g'), gone('h')] })
    expect(two.above()).toContain('Copy the content into other blocks, then delete the ones named here.')
  })
})
