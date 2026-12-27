import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import type { Editor } from '@tiptap/vue-3'
import { getQuery, readBody, setResponseStatus } from 'h3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, nextTick } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema, Document } from '#kestrel-admin/types/api'
import type { SerializedBlock, SerializedField } from '#kestrel-admin/types/kestrel'
import { answerQuestion, currentQuestion } from '#kestrel-admin/composables/useConfirmQuestion'
import type { BlockTreeCtx } from '../utils/block-tree'
import type { EditorExpose } from '../utils/editor-expose'
import BlockFields from './BlockFields.vue'
import BlockTree from './BlockTree.vue'
import CollectionEditor from './CollectionEditor.vue'
import RepeaterRow from './field/RepeaterRow.vue'
import RichtextToolbar from './ui/RichtextToolbar.vue'

const { schema, card } = vi.hoisted(() => {
  const field = (type: string, rest: Partial<SerializedField> = {}): SerializedField => ({
    type,
    required: false,
    unique: false,
    localized: false,
    ...rest,
  })
  const rows = (label: string) =>
    field('repeater', { label, options: { fields: { text: field('richtext', { label: 'Row text' }) } } })
  const card: SerializedBlock = {
    name: 'card',
    label: 'Card',
    fields: { text: field('richtext', { label: 'Text' }), lines: rows('Lines') },
  }
  const kept: AdminSchema['collections'][number] = {
    name: 'kept',
    mode: 'multi',
    translatable: false,
    routed: false,
    published: false,
    hasSlug: false,
    seo: false,
    status: true,
    layoutField: false,
    nav: true,
    placement: 'rail',
    blocks: { enabled: true },
    editor: 'blocks',
    fields: {
      name: field('text', { label: 'Name' }),
      rows: rows('Rows'),
      body: field('json', { label: 'Body' }),
      status: field('choice', {
        label: 'Status',
        options: {
          choices: [
            { value: 'draft', label: 'Draft' },
            { value: 'live', label: 'Live' },
          ],
        },
      }),
    },
    workflow: { field: 'status', live: 'live', draft: 'draft' },
    fieldLayout: [
      { kind: 'row', fields: ['name'], tracks: [1] },
      { kind: 'row', fields: ['rows'], tracks: [1] },
    ],
    editorOwned: ['body'],
    capabilities: {
      readAny: { method: 'GET', path: '/admin/kept/:id' },
      update: { method: 'PATCH', path: '/kept/:id' },
      workingCopy: { method: 'GET', path: '/admin/kept/:id/working-copy' },
      saveWorkingCopy: { method: 'PUT', path: '/admin/kept/:id/working-copy' },
    },
  }
  const schema: AdminSchema = {
    locales: { all: ['de'], primary: 'de', prefixPrimary: false },
    collections: [kept],
    features: [],
    capabilities: {},
  }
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
    matches: false,
    media,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })
  refuse = false
  let copy: Record<string, unknown> | null = null
  const written = async (event: Parameters<typeof readBody>[0], write: (body: Record<string, unknown>) => unknown) => {
    const body = boundaryCast<Record<string, unknown>>(await readBody(event), 'json')
    if (refuse) {
      setResponseStatus(event, 422)
      return { error: 'no', code: 'VALIDATION', details: { fields: [{ field: 'name', message: 'no' }] } }
    }
    if (Number(getQuery(event).expectedUpdatedAt) !== record.updatedAt) {
      setResponseStatus(event, 409)
      return {
        error: 'stale',
        code: 'CONFLICT',
        retryable: false,
        details: { reason: 'stale', updatedAt: record.updatedAt },
      }
    }
    return write(body)
  }
  unregister.push(
    registerEndpoint('/api/admin/kept/e1', { method: 'GET', handler: () => record }),
    registerEndpoint('/api/kept/e1', {
      method: 'PATCH',
      handler: (event) => written(event, (body) => (record = { ...record, ...body, updatedAt: record.updatedAt + 1 })),
    }),
    registerEndpoint('/api/admin/kept/e1/working-copy', { method: 'GET', handler: () => copy }),
    registerEndpoint('/api/admin/kept/e1/working-copy', {
      method: 'PUT',
      handler: (event) =>
        written(
          event,
          (snapshot) =>
            (copy = {
              collection: 'kept',
              documentId: 'e1',
              locale: 'de',
              snapshot,
              updatedAt: record.updatedAt + 1,
              baseUpdatedAt: record.updatedAt,
              bytes: 10,
              baseRevisionId: null,
              mine: true,
            }),
        ),
    }),
  )
})
afterEach(() => {
  answerQuestion(false)
  mounted.splice(0).forEach((wrapper) => wrapper.unmount())
  unregister.splice(0).forEach((off) => off())
  vi.restoreAllMocks()
  document.body.innerHTML = ''
  window.localStorage.clear()
})

type Texts = readonly string[]
const linesOf = (texts: Texts) => texts.map((text) => ({ text }))
const blockOf = (id: string, text: string, lines: Texts = []) => ({
  id,
  type: 'card',
  props: { text, lines: linesOf(lines) },
})

interface Part {
  element: Element
  vm: { $emit: (event: string, ...given: unknown[]) => void }
  props: (name: string) => unknown
}

async function open(rows: Texts, body: ReturnType<typeof blockOf>[] = []) {
  record = { id: 'e1', name: 'One', rows: linesOf(rows), body, status: 'draft', createdAt: 0, updatedAt: 1 }
  const wrapper = await mountSuspended(CollectionEditor, {
    props: { collection: 'kept', id: 'e1' },
    attachTo: document.body,
  })
  mounted.push(wrapper)
  await vi.waitFor(() => expect(wrapper.find('[data-field-key="rows"]').exists()).toBe(true))
  const exposed = boundaryCast<EditorExpose>(wrapper.vm, 'host')
  const settled = async () => {
    for (let i = 0; i < 6; i++) await nextTick()
  }
  const questions: string[] = []

  const within = (place: Element, component: typeof RichtextToolbar | typeof RepeaterRow): Part[] =>
    boundaryCast<Part[]>(wrapper.findAllComponents(component), 'host').filter(({ element }) => place.contains(element))
  const editors = async (key: string): Promise<Editor[]> => {
    const field = wrapper.get(`[data-field-key="${key}"]`)
    await vi.waitFor(() => expect(field.findAll('.ProseMirror')).toHaveLength(field.findAll('.ui-richtext').length))
    return within(field.element, RichtextToolbar).map((toolbar) =>
      boundaryCast<Editor>(toolbar.props('editor'), 'host'),
    )
  }
  const press = async (key: string, action: 'duplicate' | 'remove', at: number) => {
    await wrapper.findAll(`[data-field-key="${key}"] .ui-repeater__${action}`)[at]?.trigger('click')
    await settled()
  }
  return {
    wrapper,
    within,
    exposed,
    settled,
    questions,
    editors,
    ops: () => boundaryCast<BlockTreeCtx>(wrapper.findComponent(BlockTree).props('ctx'), 'host').ops,
    duplicate: (key: string, at: number) => press(key, 'duplicate', at),
    remove: (key: string, at: number) => press(key, 'remove', at),
    write: async (key: string, at: number, text: string) => {
      ;(await editors(key))[at]?.commands.insertContentAt(1, text)
      await settled()
    },
    colleague: async () => {
      record = { ...record, status: record.status === 'live' ? 'draft' : 'live', updatedAt: record.updatedAt + 1 }
      document.dispatchEvent(new Event('visibilitychange'))
      await vi.waitFor(() => expect(exposed.workingCopy?.live).toBe(record.status === 'live'), { interval: 2 })
      await settled()
    },
    save: async (): Promise<boolean> => {
      let answer: boolean | undefined
      void exposed.save().then((saved) => {
        answer = saved
      })
      await vi.waitFor(
        () => {
          const question = currentQuestion()?.question
          if (question) {
            questions.push(
              (question.warning ?? [])
                .flatMap((part) =>
                  typeof part === 'string'
                    ? []
                    : part.map(({ name = '', text = '' }) => `${name}${text}`.replaceAll('\u00a0', ' ')),
                )
                .join('\n'),
            )
            answerQuestion(true)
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
    const { wrapper, remove, write, save, questions, settled } = await open([
      `<p>Gate</p>${picture('Harbour')}`,
      '<p>Quay</p>',
    ])
    await remove('rows', 0)
    await wrapper.get('[data-field-key="rows"] .ui-repeater__add').trigger('click')
    await settled()
    await write('rows', 1, 'Gate')
    expect(await save()).toBe(true)
    expect(questions).toEqual([])
  })

  it.each(['duplicated', 'pasted'])(
    'says at the text of a %s block what goes and asks for it once the block itself is deleted',
    async (way) => {
      const { wrapper, ops, write, save, questions, settled } = await open(
        [],
        [blockOf('b1', picture(''), [picture('')]), blockOf('b2', '<p>Gate</p>')],
      )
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
    },
  )

  it('asks for the same table in another row although the first one was agreed to and the save was refused', async () => {
    const { write, save, questions } = await open([TABLE, TABLE])
    await write('rows', 0, 'x')
    refuse = true
    expect(await save()).toBe(false)
    await write('rows', 1, 'y')
    expect(await save()).toBe(false)
    refuse = false
    expect(await save()).toBe(true)
    expect(questions).toEqual([
      expect.stringContaining('Row 1 › Row text: 1 table.'),
      expect.stringContaining('Row 2 › Row text: 1 table.'),
    ])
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

  it('names what a row held that an undo brought back, not what the deleted row held whose words it is given', async () => {
    const { exposed, remove, write, save, questions, settled } = await open([picture('Harbour'), `<p>Gate</p>${TABLE}`])
    await remove('rows', 0)
    exposed.undo()
    await settled()
    await remove('rows', 1)
    await write('rows', 0, 'Gate')
    expect(await save()).toBe(true)
    expect(questions).toEqual(['Rows › Row 1 › Row text: 1 image (“Harbour”).'])
  })

  it('asks for a deleted row of a block that a duplicate of the block still has', async () => {
    const { wrapper, ops, remove, write, save, questions, settled } = await open(
      [],
      [blockOf('b1', '<p>Mon</p>', [picture('Ferry'), '<p>Quay</p>'])],
    )
    ops().duplicate('b1')
    await vi.waitFor(() => expect(wrapper.findAll('[data-block-id]')).toHaveLength(2))
    await write('lines', 0, 'x')
    ops().select('b1')
    await settled()
    await remove('lines', 0)
    expect(await save()).toBe(true)
    expect(questions).toEqual(['Card (position 2) › Lines › Row 1 › Row text: 1 image (“Ferry”).'])
  })

  it.each([
    ['a table', TABLE],
    ['plain words', '<p>Gate</p>'],
  ])(
    'knows the stored rows when someone else publishes the entry after a row with %s was deleted',
    async (_name, deleted) => {
      const { colleague, remove, write, save, questions } = await open([deleted, picture('')])
      await remove('rows', 0)
      await write('rows', 0, 'x')
      await colleague()
      expect(await save()).toBe(true)
      expect(questions).toEqual(['Rows › Row 1 › Row text: 1 image without alt text.'])
    },
  )

  it('knows the rows of a duplicated block by what they were before it was duplicated, whatever their words', async () => {
    const { wrapper, ops, remove, write, save, questions, settled } = await open(
      [],
      [blockOf('b1', '<p>Mon</p>', [picture('Ferry'), `<p>Quay</p>${picture('Lock')}`])],
    )
    ops().select('b1')
    await settled()
    await write('lines', 0, 'Quay')
    await write('lines', 1, 'x')
    ops().duplicate('b1')
    await vi.waitFor(() => expect(wrapper.findAll('[data-block-id]')).toHaveLength(2))
    await settled()
    await remove('lines', 1)
    ops().select('b1')
    await settled()
    await remove('lines', 0)
    expect(await save()).toBe(true)
    expect(questions[0]?.split('\n')).toEqual([
      'Card (position 1) › Lines › Row 1 › Row text: 1 image (“Lock”).',
      'Card (position 2) › Lines › Row 1 › Row text: 1 image (“Ferry”).',
    ])
  })
})

interface Stored {
  html: string
  name: string
  mark: string
}
const pictured = (alt: string, words = ''): Stored => ({
  html: `${words}${picture(alt)}`,
  name: `“${alt}”`,
  mark: `alt="${alt}"`,
})
const TABLED: Stored = { html: `<p>Gate</p>${TABLE}`, name: '1 table', mark: '<table' }
const STORED: Record<string, Stored> = {
  row1: pictured('Harbour'),
  row2: TABLED,
  row3: TABLED,
  text: { html: '<p>Mon <small>late</small></p>', name: 'Small print', mark: '<small' },
  line1: pictured('Ferry'),
  line2: pictured('Lock', '<p>Quay</p>'),
}
const htmlOf = (name: string): string => STORED[name]?.html ?? ''

type Origin = string | null
interface Origins {
  rows: Origin[]
  blocks: Record<string, { text: Origin; lines: Origin[] }>
}
interface FormValues {
  rows: { text: string }[]
  body: { id: string; props: { text: string; lines?: { text: string }[] | null } }[]
}

function randomOf(seed: number) {
  let state = seed
  return (below: number): number => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return Math.floor((((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32) * below)
  }
}

async function sequence(seed: number, length: number) {
  const { wrapper, within, exposed, settled, questions, ops, colleague, save } = await open(
    ['row1', 'row2', 'row3'].map(htmlOf),
    [blockOf('b1', htmlOf('text'), ['line1', 'line2'].map(htmlOf))],
  )
  const random = randomOf(seed)
  const steps: string[] = []
  let clock = 1_000_000
  vi.spyOn(Date, 'now').mockImplementation(() => clock)
  const values = () =>
    boundaryCast<FormValues>(
      JSON.parse(JSON.stringify(boundaryCast<{ values: FormValues }>(wrapper.vm, 'host').values)),
      'json',
    )
  let origins: Origins = { rows: ['row1', 'row2', 'row3'], blocks: { b1: { text: 'text', lines: ['line1', 'line2'] } } }
  const stateNow = () => JSON.stringify([values().rows, values().body])
  let history = [{ state: stateNow(), origins: structuredClone(origins) }]
  let at = 0

  const selected = () => wrapper.findComponent(BlockFields)
  const selectedId = () => boundaryCast<{ id: string }>(selected().props('block'), 'host').id
  const toolbarIn = (place: Element) => within(place, RichtextToolbar)[0]
  const write = async (place: Element) => {
    await vi.waitFor(() => expect(toolbarIn(place)?.props('editor')).toBeTruthy(), { interval: 2 })
    const editor = boundaryCast<Editor>(toolbarIn(place)?.props('editor'), 'host')
    await new Promise((resolve) => setTimeout(resolve))
    const word = ['x', 'Gate', 'Quay', 'Mon'][random(4)] ?? ''
    if (random(2) === 0) editor.commands.setContent(`<p>${word}</p>`, { emitUpdate: true })
    else editor.commands.insertContentAt(1, `${word} `)
    return word
  }

  const listStep = async (list: 'rows' | 'lines', known: Origin[]): Promise<string | null> => {
    if (list === 'rows' && selected().exists()) {
      ops().select(null)
      await settled()
    }
    const field = wrapper.get(`[data-field-key="${list}"]`)
    const rows = within(field.element, RepeaterRow)
    const i = random(Math.max(1, rows.length))
    const row = rows[i]
    const kind = [
      'add',
      'duplicate',
      'duplicate',
      'remove',
      'remove',
      'remove',
      'move',
      'write',
      'write',
      'write',
      'write',
      'write',
    ][random(12)]
    if (kind === 'add' || !row) {
      await field.get('.ui-repeater__add').trigger('click')
      known.push(null)
      return `${list}: add`
    }
    if (kind === 'duplicate') {
      row.vm.$emit('duplicate')
      known.splice(i + 1, 0, known[i] ?? null)
      return `${list}: duplicate ${i}`
    }
    if (kind === 'remove') {
      row.vm.$emit('remove')
      known.splice(i, 1)
      return `${list}: remove ${i}`
    }
    if (kind === 'move') {
      if (i + 1 >= rows.length) return null
      row.vm.$emit('move', 1)
      known.splice(i, 2, known[i + 1] ?? null, known[i] ?? null)
      return `${list}: move ${i}`
    }
    if (!toolbarIn(row.element)) {
      row.vm.$emit('reveal')
      await settled()
    }
    return `${list}: write ${i} ${await write(row.element)}`
  }

  const blockStep = async (): Promise<string | null> => {
    const ids = values().body.map(({ id }) => id)
    const id = ids[random(Math.max(1, ids.length))]
    const kind = ['remove', 'duplicate', 'paste', 'select'][random(4)]
    if (id === undefined) return null
    if (kind === 'remove') ops().remove(id)
    else if (kind !== 'select') {
      if (kind === 'duplicate') ops().duplicate(id)
      else {
        ops().copy(id)
        ops().pasteAfter(id)
      }
      await vi.waitFor(() => expect(values().body).toHaveLength(ids.length + 1), { interval: 2 })
      const added = values().body.find((block) => !ids.includes(block.id))?.id ?? ''
      origins.blocks[added] = structuredClone(origins.blocks[id]) ?? { text: null, lines: [] }
    } else ops().select(id)
    return `block ${id}: ${kind}`
  }

  const historyStep = async (): Promise<string | null> => {
    const back = random(3) > 0
    if (back ? !exposed.canUndo : !exposed.canRedo) return null
    if (back) exposed.undo()
    else exposed.redo()
    await settled()
    const state = stateNow()
    const found = back
      ? history.slice(0, at + 1).findLastIndex((entry) => entry.state === state)
      : history.findIndex((entry, i) => i >= at && entry.state === state)
    if (found < 0)
      throw new Error(
        `${back ? 'undo' : 'redo'} led to a state that never was, after ${steps.join(', ')}\nnow    ${state}\nbefore ${history[at]?.state}`,
      )
    at = found
    origins = structuredClone(history[at]?.origins ?? origins)
    return back ? 'undo' : 'redo'
  }

  const refusedSave = async (): Promise<string | null> => {
    if (!exposed.dirty) return null
    refuse = true
    expect(await save()).toBe(false)
    refuse = false
    return 'refused save'
  }

  const colleagueStep = async (): Promise<string | null> => {
    if (!exposed.dirty || exposed.canRedo) return null
    await colleague()
    history = [{ state: stateNow(), origins: structuredClone(origins) }]
    at = 0
    return `colleague: ${record.status === 'live' ? 'publish' : 'take offline'}`
  }

  const step = async (): Promise<string | null> => {
    const kind = random(21)
    if (kind === 20) return colleagueStep()
    if (kind < 9) return listStep('rows', origins.rows)
    if (kind < 12) return blockStep()
    if (kind < 15) return historyStep()
    if (kind < 16) return refusedSave()
    if (!selected().exists()) {
      const id = values().body[0]?.id
      if (id === undefined) return null
      ops().select(id)
      await settled()
    }
    const known = origins.blocks[selectedId()]
    if (!known) return null
    return kind === 19
      ? `text: write ${await write(wrapper.get('[data-field-key="text"]').element)}`
      : listStep('lines', known.lines)
  }

  for (let i = 0; i < length; i++) {
    clock += random(4) === 0 ? 10 : 1000
    const said = await step()
    await settled()
    if (said === null) continue
    steps.push(said)
    const state = stateNow()
    if (said === 'undo' || said === 'redo' || state === history[at]?.state) continue
    history = [...history.slice(0, at + 1), { state, origins: structuredClone(origins) }]
    at++
  }

  const { rows, body } = values()
  const live = [
    ...rows.map(({ text }, i) => ({ text, origin: origins.rows[i] ?? null })),
    ...body.flatMap(({ id, props }) => [
      { text: props.text, origin: origins.blocks[id]?.text ?? null },
      ...(props.lines ?? []).map(({ text }, i) => ({ text, origin: origins.blocks[id]?.lines[i] ?? null })),
    ]),
  ].map(({ text, origin }) => ({ text: text ?? '', origin }))
  const lost = live.filter(({ text, origin }) => origin !== null && !text.includes(STORED[origin]?.mark ?? ''))
  const missing = Object.keys(STORED).filter(
    (name) =>
      live.some(({ origin }) => origin === name) &&
      live.every(({ text, origin }) => origin !== name || lost.some((one) => one.origin === name && one.text === text)),
  )
  const saved = !exposed.dirty || (await save())
  const namesOf = (origins: Origin[]) => origins.map((origin) => STORED[origin ?? '']?.name ?? '').sort()
  const asked = (question: string) =>
    namesOf(Object.keys(STORED))
      .filter((name, i, all) => all.indexOf(name) === i)
      .flatMap((name) => Array.from({ length: question.split(name).length - 1 }, () => name))
  return {
    steps,
    saved,
    questions,
    asked: questions.map(asked),
    missing: namesOf(missing),
    lost: namesOf(lost.map(({ origin }) => origin)),
    touched: live.some(({ text, origin }) => origin !== null && text !== htmlOf(origin)),
  }
}

const without = (names: readonly string[], others: readonly string[]) =>
  others.reduce((left, name) => (left.includes(name) ? left.toSpliced(left.indexOf(name), 1) : left), [...names])

describe('CollectionEditor after any sequence of steps', () => {
  it.each([2, 6, 7, 10, 24, 35, 41, 57])(
    'has named every stored table, picture and format that a save takes out of a text, sequence %i',
    async (seed) => {
      const { steps, saved, questions, asked, missing, lost, touched } = await sequence(seed, 12)
      const said = `${steps.join(', ')}\nasked: ${questions.join('\n')}`
      expect(saved, said).toBe(true)
      expect(
        asked.map((names) => without(missing, names)).sort((a, b) => a.length - b.length)[0] ?? missing,
        said,
      ).toEqual([])
      if (!steps.includes('refused save')) expect(without(asked.at(-1) ?? [], lost), said).toEqual([])
      if (!steps.includes('refused save') && !touched) expect(questions, said).toEqual([])
    },
  )
})
