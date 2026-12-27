import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import type { Editor } from '@tiptap/vue-3'
import { readBody, setResponseStatus } from 'h3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema, Document } from '#kestrel-admin/types/api'
import type { SerializedBlock, SerializedField } from '#kestrel-admin/types/kestrel'
import { answerQuestion, currentQuestion } from '#kestrel-admin/composables/useConfirmQuestion'
import type { EditorExpose } from '../utils/editor-expose'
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
  const card: SerializedBlock = { name: 'card', label: 'Card', fields: { text: field('richtext', { label: 'Text' }) } }
  const stored: AdminSchema['collections'][number] = {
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
      bio: field('richtext', { label: 'Biography' }),
      status: field('choice', {
        required: true,
        options: {
          choices: [
            { value: 'draft', label: 'draft' },
            { value: 'published', label: 'published' },
          ],
        },
      }),
      body: field('json', { label: 'Body' }),
    },
    fieldLayout: [
      { kind: 'row', fields: ['name'], tracks: [1] },
      { kind: 'row', fields: ['bio'], tracks: [1] },
    ],
    editorOwned: ['body', 'status'],
    workflow: { field: 'status', live: 'published', draft: 'draft' },
    capabilities: {
      readAny: { method: 'GET', path: '/admin/kept/:id' },
      update: { method: 'PATCH', path: '/kept/:id' },
    },
  }
  const copied: typeof stored = {
    ...stored,
    name: 'copied',
    blocks: { enabled: false },
    editor: 'fields',
    fields: { name: stored.fields.name!, bio: stored.fields.bio!, status: stored.fields.status! },
    editorOwned: ['status'],
    capabilities: {
      readAny: { method: 'GET', path: '/admin/copied/:id' },
      update: { method: 'PATCH', path: '/copied/:id' },
      workingCopy: { method: 'GET', path: '/admin/copied/:id/working-copy' },
      saveWorkingCopy: { method: 'PUT', path: '/admin/copied/:id/working-copy' },
      applyWorkingCopy: { method: 'POST', path: '/admin/copied/:id/working-copy/apply' },
      discardWorkingCopy: { method: 'DELETE', path: '/admin/copied/:id/working-copy' },
    },
  }
  const versioned: typeof stored = {
    ...copied,
    name: 'versioned',
    fields: {
      ...copied.fields,
      rows: field('repeater', {
        label: 'Rows',
        options: { fields: { text: field('richtext', { label: 'Row text' }) } },
      }),
    },
    fieldLayout: [...(stored.fieldLayout ?? []), { kind: 'row', fields: ['rows'], tracks: [1] }],
    capabilities: {
      readAny: { method: 'GET', path: '/admin/versioned/:id' },
      update: { method: 'PATCH', path: '/versioned/:id' },
      revisions: { method: 'GET', path: '/admin/versioned/:id/revisions' },
      revision: { method: 'GET', path: '/admin/versioned/:id/revisions/:revisionId' },
      restoreRevision: { method: 'POST', path: '/admin/versioned/:id/revisions/:revisionId/restore' },
    },
  }
  const schema: AdminSchema = {
    locales: { all: ['de'], primary: 'de', prefixPrimary: false },
    collections: [stored, copied, versioned],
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

const unregister: (() => void)[] = []
const mounted: { unmount: () => void }[] = []
let record: Document
let sent: Record<string, unknown>[]
let refuse: boolean
let corrected: Record<string, unknown>[]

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
  record = {
    id: 'e1',
    name: 'One',
    bio: TABLE,
    status: 'draft',
    body: [{ id: 'b1', type: 'card', props: { text: '<p><img src="/a.png" alt="Harbour"></p><p>Quay</p>' } }],
    createdAt: 0,
    updatedAt: 1,
  }
  sent = []
  refuse = false
  corrected = []
  unregister.push(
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
        return corrected.length === 0
          ? record
          : { ...record, _corrected: { corrections: corrected, total: corrected.length } }
      },
    }),
  )
})
afterEach(() => {
  answerQuestion(false)
  mounted.splice(0).forEach((wrapper) => wrapper.unmount())
  unregister.splice(0).forEach((off) => off())
  document.body.innerHTML = ''
})

async function open(collection = 'kept') {
  const wrapper = await mountSuspended(CollectionEditor, { props: { collection, id: 'e1' }, attachTo: document.body })
  mounted.push(wrapper)
  await vi.waitFor(() => expect(wrapper.find('[data-field-key="bio"] .ProseMirror').exists()).toBe(true))
  const editorOf = (key: string) =>
    boundaryCast<Editor>(
      wrapper.get(`[data-field-key="${key}"]`).findComponent(RichtextToolbar).props('editor'),
      'host',
    )
  return {
    wrapper,
    exposed: boundaryCast<EditorExpose>(wrapper.vm, 'host'),
    editorOf,
    notice: (key: string) => wrapper.find(`[data-field-key="${key}"] .ui-richtext__loss`),
  }
}

const asked = async (): Promise<string> => {
  await vi.waitFor(() => expect(currentQuestion()).not.toBeNull())
  const question = currentQuestion()?.question
  return [
    question?.title,
    question?.text,
    ...(question?.warning ?? []).flatMap((part) =>
      typeof part === 'string' ? [part] : part.map(({ name = '', text = '' }) => `${name}${text}`),
    ),
    question?.confirm,
  ].join('\n')
}

describe('CollectionEditor and stored content its texts cannot keep', () => {
  it('stores the unchanged text as it is when another field is saved, without a question', async () => {
    const { wrapper, exposed } = await open()
    await wrapper.get('[data-field-key="name"] input').setValue('Two')
    expect(await exposed.save()).toBe(true)
    expect(currentQuestion()).toBeNull()
    expect(sent).toEqual([{ name: 'Two' }])
  })

  it('asks before the first save that removes it, writes nothing on a no and holds the stored text again once the change is taken back', async () => {
    const { exposed, editorOf, notice } = await open()
    await vi.waitFor(() => expect(notice('bio').text()).toContain('Removed when you change this text and save'))
    editorOf('bio').commands.insertContentAt(1, 'x')
    await vi.waitFor(() => expect(notice('bio').text()).toContain('Removed when you save: 1\u00a0table.'))
    const saved = exposed.save()
    expect(await asked()).toContain('Biography: 1\u00a0table.')
    answerQuestion(false)
    expect(await saved).toBe(false)
    expect(sent).toEqual([])
    expect(exposed.dirty).toBe(true)

    editorOf('bio').commands.deleteRange({ from: 1, to: 2 })
    await vi.waitFor(() => expect(exposed.dirty).toBe(false))
    expect(notice('bio').text()).toContain('Removed when you change this text and save')
  })

  it('asks once: neither the save after a refused one nor the next change asks again, the same content stored anew does', async () => {
    const { wrapper, exposed, editorOf } = await open()
    editorOf('bio').commands.insertContentAt(1, 'x')
    refuse = true
    const refused = exposed.save()
    await asked()
    answerQuestion(true)
    expect(await refused).toBe(false)
    refuse = false
    expect(await exposed.save()).toBe(true)
    expect(sent.at(-1)).toMatchObject({ bio: '<p>xMon | 9</p>' })
    editorOf('bio').commands.insertContentAt(1, 'y')
    expect(await exposed.save()).toBe(true)
    expect(currentQuestion()).toBeNull()

    record = { ...record, bio: TABLE, updatedAt: record.updatedAt + 1 }
    await exposed.reload()
    await vi.waitFor(() => expect(wrapper.find('[data-field-key="bio"] .ui-richtext__loss').exists()).toBe(true))
    editorOf('bio').commands.insertContentAt(1, 'x')
    const again = exposed.save()
    expect(await asked()).toContain('1\u00a0table')
    answerQuestion(false)
    expect(await again).toBe(false)
  })

  it('puts the status back when publishing would remove it and the answer is no', async () => {
    const { exposed, editorOf } = await open()
    editorOf('bio').commands.insertContentAt(1, 'x')
    const published = exposed.setStatus('published')
    const question = await asked()
    expect(question).toContain('Deleted when you publish:')
    expect(question).toContain('Delete and publish')
    answerQuestion(false)
    await published
    expect(exposed.status).toBe('draft')
    expect(sent).toEqual([])
  })

  it('names the block of a text and keeps the notice while its block is not on screen', async () => {
    const { wrapper, exposed, editorOf, notice } = await open()
    const node = () => wrapper.get('[data-block-id="b1"] .block-tree__node-label')
    await node().trigger('click')
    await vi.waitFor(() => expect(notice('text').text()).toContain('1\u00a0image (“Harbour”)'))
    editorOf('text').commands.insertContentAt(1, 'x')
    await vi.waitFor(() => expect(notice('text').text()).toContain('Removed when you save'))
    const saved = exposed.save()
    expect(await asked()).toContain('Card (position 1) › Text: 1\u00a0image (“Harbour”).')
    answerQuestion(true)
    expect(await saved).toBe(true)
    await vi.waitFor(() => expect(notice('text').exists()).toBe(false))
  })

  it('asks once before a live entry goes offline with it, leaves the entry live on a no and says that a copy changes nothing online', async () => {
    record = { ...record, status: 'published' }
    unregister.push(
      registerEndpoint('/api/admin/copied/e1', { method: 'GET', handler: () => record }),
      registerEndpoint('/api/admin/copied/e1/working-copy', { method: 'GET', handler: () => null }),
    )
    const { wrapper, exposed, editorOf } = await open('copied')
    editorOf('bio').commands.insertContentAt(1, 'x')
    await vi.waitFor(() => expect(exposed.dirty).toBe(true))
    const step = exposed.setStatus('draft')
    const unpublish = () =>
      [...document.querySelectorAll<HTMLElement>('[role="dialog"] button')].find(
        (button) => button.textContent?.trim() === 'Unpublish',
      )
    await vi.waitFor(() => expect(unpublish()).toBeDefined())
    unpublish()?.click()
    expect(await asked()).toContain('The published version only changes when the working copy is published.')
    answerQuestion(false)
    await step
    expect(unpublish()).toBeUndefined()
    expect(exposed.status).toBe('published')
    expect(exposed.dirty).toBe(true)
    expect(wrapper.find('.editor__error').exists()).toBe(false)
  })

  it.each([
    [
      'promises the versions when the newest one holds the stored text',
      TABLE,
      'The previous version is under “Versions” and can be restored from there.',
    ],
    [
      'says that the stored text is lost when the newest version holds another one',
      '<p>Older</p>',
      'The previous version cannot be restored afterwards.',
    ],
  ])('%s', async (_name, bio, promise) => {
    unregister.push(
      registerEndpoint('/api/admin/versioned/e1', { method: 'GET', handler: () => record }),
      registerEndpoint('/api/admin/versioned/e1/revisions', {
        method: 'GET',
        handler: () => ({ items: [{ id: 'r1', skipped: false, live: false, label: null }], total: 1 }),
      }),
      registerEndpoint('/api/admin/versioned/e1/revisions/r1', {
        method: 'GET',
        handler: () => ({ id: 'r1', snapshot: { ...record, bio } }),
      }),
    )
    const { exposed, editorOf } = await open('versioned')
    editorOf('bio').commands.insertContentAt(1, 'x')
    const saved = exposed.save()
    expect(await asked()).toContain(promise)
    answerQuestion(false)
    expect(await saved).toBe(false)
  })

  const copyOf = (bio: string) => ({
    collection: 'copied',
    documentId: 'e1',
    locale: 'de',
    snapshot: { name: 'One', bio },
    updatedAt: 5,
    baseUpdatedAt: 1,
    baseRevisionId: null,
    mine: true,
  })

  it.each([
    [
      'a table only the working copy holds is lost',
      '<p>Published</p>',
      'The previous version cannot be restored afterwards.',
    ],
    [
      'the published version still holds a table the working copy has as well',
      TABLE,
      'The published version only changes when the working copy is published.',
    ],
  ])('says that %s', async (_name, published, sentence) => {
    record = { ...record, status: 'published', bio: published }
    unregister.push(
      registerEndpoint('/api/admin/copied/e1', { method: 'GET', handler: () => record }),
      registerEndpoint('/api/admin/copied/e1/working-copy', { method: 'GET', handler: () => copyOf(TABLE) }),
    )
    const { exposed, editorOf } = await open('copied')
    editorOf('bio').commands.insertContentAt(1, 'x')
    const saved = exposed.save()
    expect(await asked()).toContain(sentence)
    answerQuestion(false)
    expect(await saved).toBe(false)
  })

  it('shows the save as running while the versions are read, and asks about a removal made meanwhile as well', async () => {
    record = { ...record, rows: [{ text: TABLE }] }
    let answer = () => {}
    const waiting = new Promise<void>((resolve) => {
      answer = resolve
    })
    unregister.push(
      registerEndpoint('/api/admin/versioned/e1', { method: 'GET', handler: () => record }),
      registerEndpoint('/api/admin/versioned/e1/revisions', {
        method: 'GET',
        handler: () => waiting.then(() => ({ items: [], total: 0 })),
      }),
      registerEndpoint('/api/versioned/e1', {
        method: 'PATCH',
        handler: async (event) => {
          sent.push(boundaryCast<Record<string, unknown>>(await readBody(event), 'json'))
          return record
        },
      }),
    )
    const { exposed, wrapper, editorOf } = await open('versioned')
    await vi.waitFor(() => expect(wrapper.findAll('[data-field-key="rows"] .ProseMirror')).toHaveLength(1))
    editorOf('bio').commands.insertContentAt(1, 'x')
    const saved = exposed.save()
    await vi.waitFor(() => expect(exposed.saving).toBe(true))
    expect(await exposed.save()).toBe(false)
    expect(wrapper.get('[data-field-key="bio"] .ProseMirror').attributes('contenteditable')).toBe('true')
    editorOf('rows').commands.insertContentAt(1, 'y')
    answer()
    expect(await asked()).toContain('Biography: 1\u00a0table.')
    expect(exposed.saving).toBe(false)
    const first = currentQuestion()?.number
    answerQuestion(true)
    await vi.waitFor(() => expect(currentQuestion()?.number).toBeGreaterThan(first ?? 0))
    expect(await asked()).toContain('Row text: 1\u00a0table.')
    expect(sent).toEqual([])
    answerQuestion(false)
    expect(await saved).toBe(false)
  })

  it('neither asks nor saves once the editor was left while the versions are read', async () => {
    let answer = () => {}
    const waiting = new Promise<void>((resolve) => {
      answer = resolve
    })
    unregister.push(
      registerEndpoint('/api/admin/versioned/e1', { method: 'GET', handler: () => record }),
      registerEndpoint('/api/admin/versioned/e1/revisions', {
        method: 'GET',
        handler: () => waiting.then(() => ({ items: [], total: 0 })),
      }),
      registerEndpoint('/api/versioned/e1', {
        method: 'PATCH',
        handler: () => {
          sent.push({})
          return record
        },
      }),
    )
    const { exposed, wrapper, editorOf } = await open('versioned')
    editorOf('bio').commands.insertContentAt(1, 'x')
    const saved = exposed.save()
    await vi.waitFor(() => expect(exposed.saving).toBe(true))
    wrapper.unmount()
    answer()
    expect(await Promise.race([saved, asked()])).toBe(false)
    expect(currentQuestion()).toBeNull()
    expect(sent).toEqual([])
  })

  it('knows the row that lost its picture when its words are new and another row is deleted', async () => {
    record = { ...record, rows: [{ text: '<p><img src="/a.png" alt="Harbour"></p>' }, { text: '<p>Gate</p>' }] }
    unregister.push(
      registerEndpoint('/api/admin/versioned/e1', { method: 'GET', handler: () => record }),
      registerEndpoint('/api/admin/versioned/e1/revisions', {
        method: 'GET',
        handler: () => ({ items: [], total: 0 }),
      }),
    )
    const { wrapper, exposed } = await open('versioned')
    await vi.waitFor(() => expect(wrapper.findAll('[data-field-key="rows"] .ProseMirror')).toHaveLength(2))
    const first = boundaryCast<Editor>(
      wrapper.get('[data-field-key="rows"]').findComponent(RichtextToolbar).props('editor'),
      'host',
    )
    first.commands.insertContentAt(1, 'Gate at night')
    await wrapper.findAll('[data-field-key="rows"] .ui-repeater__remove')[1]!.trigger('click')
    await vi.waitFor(() => expect(wrapper.findAll('[data-field-key="rows"] .ProseMirror')).toHaveLength(1))
    const saved = exposed.save()
    expect(await asked()).toContain('Row text: 1\u00a0image (“Harbour”).')
    answerQuestion(false)
    expect(await saved).toBe(false)
  })
  it('asks for a row that an undo brought back after it was edited and deleted', async () => {
    record = { ...record, rows: [{ text: TABLE }, { text: '<p>Gate</p>' }] }
    unregister.push(
      registerEndpoint('/api/admin/versioned/e1', { method: 'GET', handler: () => record }),
      registerEndpoint('/api/admin/versioned/e1/revisions', {
        method: 'GET',
        handler: () => ({ items: [], total: 0 }),
      }),
    )
    const { wrapper, exposed } = await open('versioned')
    const texts = () => wrapper.findAll('[data-field-key="rows"] .ProseMirror')
    await vi.waitFor(() => expect(texts()).toHaveLength(2))
    boundaryCast<Editor>(
      wrapper.get('[data-field-key="rows"]').findComponent(RichtextToolbar).props('editor'),
      'host',
    ).commands.insertContentAt(1, 'x')
    await vi.waitFor(() => expect(exposed.dirty).toBe(true))
    await wrapper.findAll('[data-field-key="rows"] .ui-repeater__remove')[0]!.trigger('click')
    await vi.waitFor(() => expect(texts()).toHaveLength(1))
    exposed.undo()
    await vi.waitFor(() => expect(texts().map((text) => text.text())).toEqual(['xMon | 9', 'Gate']))
    await vi.waitFor(() => expect(wrapper.find('[data-field-key="rows"] .ui-richtext__loss').exists()).toBe(true), {
      timeout: 3000,
    })
    expect(wrapper.get('[data-field-key="rows"] .ui-richtext__loss').text()).toContain(
      'Removed when you save: 1\u00a0table.',
    )
    const saved = exposed.save()
    expect(await asked()).toContain('Row text: 1\u00a0table.')
    answerQuestion(false)
    expect(await saved).toBe(false)
  })

  describe('and what no text may hold', () => {
    const SCRIPTED = '<p>Quay</p><script>open()</script>'
    const above = (wrapper: Awaited<ReturnType<typeof open>>['wrapper']) =>
      wrapper
        .findAll('.editor__limits')
        .map((notice) => notice.text())
        .join('')
    const withBlocks = () => {
      record = {
        ...record,
        bio: '<p>Old</p>',
        body: [
          { id: 'b1', type: 'card', props: { text: SCRIPTED } },
          { id: 'b2', type: 'card', props: { text: '<p>Gate</p>' } },
        ],
      }
    }

    it('says above the form and in the question in how many texts something goes', async () => {
      withBlocks()
      record = { ...record, body: ['b1', 'b2'].map((id) => ({ id, type: 'card', props: { text: SCRIPTED } })) }
      const { wrapper, exposed, editorOf } = await open()
      expect(above(wrapper)).toContain(
        'Content of 2 texts is removed when you change the blocks and save, because it is not allowed there:',
      )
      await wrapper.get('[data-block-id="b1"] .block-tree__node-label').trigger('click')
      await vi.waitFor(() => expect(wrapper.find('[data-field-key="text"] .ProseMirror').text()).toBe('Quay'))
      editorOf('text').commands.insertContentAt(1, 'x')
      await vi.waitFor(() => expect(exposed.dirty).toBe(true))
      const saved = exposed.save()
      expect(await asked()).toContain('Content of 2 texts is deleted when you save:')
      answerQuestion(false)
      expect(await saved).toBe(false)
    })

    it('names the place above the form and at the field, before any change', async () => {
      withBlocks()
      const { wrapper, notice } = await open()
      expect(above(wrapper)).toContain(
        'Removed when you change the blocks and save, because it is not allowed in texts:',
      )
      expect(above(wrapper)).toContain('Card (position 1) › Text: 1\u00a0script')
      await wrapper.get('[data-block-id="b1"] .block-tree__node-label').trigger('click')
      await vi.waitFor(() =>
        expect(notice('text').text()).toContain('Removed when you change the blocks and save: 1\u00a0script.'),
      )
    })

    it('asks although only another block was changed, sends nothing on a no and asks once', async () => {
      withBlocks()
      const { wrapper, exposed, editorOf } = await open()
      await wrapper.get('[data-block-id="b2"] .block-tree__node-label').trigger('click')
      await vi.waitFor(() => expect(wrapper.find('[data-field-key="text"] .ProseMirror').text()).toBe('Gate'))
      editorOf('text').commands.insertContentAt(1, 'x')
      await vi.waitFor(() =>
        expect(above(wrapper)).toContain('Removed when you save, because it is not allowed in texts:'),
      )
      const saved = exposed.save()
      const question = await asked()
      expect(question).toContain(
        'This content is not allowed in texts. The previous version cannot be restored afterwards.',
      )
      expect(question).toContain('Card (position 1) › Text: 1\u00a0script.')
      expect(question).not.toContain('position 2')
      answerQuestion(false)
      expect(await saved).toBe(false)
      expect(sent).toEqual([])

      refuse = true
      const refused = exposed.save()
      await asked()
      answerQuestion(true)
      expect(await refused).toBe(false)
      refuse = false
      expect(await exposed.save()).toBe(true)
      expect(currentQuestion()).toBeNull()
    })

    it('uses the same words before the save, in the question and for what the server reports after it', async () => {
      withBlocks()
      record = {
        ...record,
        body: [
          { id: 'b1', type: 'card', props: { text: '<p style="text-align: center">Quay</p><script>open()</script>' } },
          { id: 'b2', type: 'card', props: { text: '<p>Gate</p>' } },
        ],
      }
      const { wrapper, exposed, editorOf } = await open()
      const lost = 'Card (position 1) › Text: alignment, 1\u00a0script'
      expect(above(wrapper)).toContain(lost)
      corrected = [
        {
          path: '/body/0/props/text',
          changes: ['disallowed-markup'],
          markup: {
            removed: [
              { element: 'p', attribute: 'style', count: 1 },
              { element: 'script', count: 1 },
            ],
            total: 2,
          },
        },
      ]
      await wrapper.get('[data-block-id="b2"] .block-tree__node-label').trigger('click')
      await vi.waitFor(() => expect(wrapper.find('[data-field-key="text"] .ProseMirror').text()).toBe('Gate'))
      editorOf('text').commands.insertContentAt(1, 'x')
      const saved = exposed.save()
      expect(await asked()).toContain(lost)
      answerQuestion(true)
      expect(await saved).toBe(true)
      await vi.waitFor(() =>
        expect(wrapper.find('[data-test="editor-corrected"]').text()).toContain(
          'Card (position 1) › Text: Deleted: alignment, 1\u00a0script.',
        ),
      )
    })

    it('keeps naming the text above the form once that text itself was changed, until it is stored without it', async () => {
      withBlocks()
      const { wrapper, exposed, editorOf } = await open()
      await wrapper.get('[data-block-id="b1"] .block-tree__node-label').trigger('click')
      await vi.waitFor(() => expect(wrapper.find('[data-field-key="text"] .ProseMirror').text()).toBe('Quay'))
      editorOf('text').commands.insertContentAt(1, 'x')
      await vi.waitFor(() =>
        expect(above(wrapper)).toContain('Removed when you save, because it is not allowed in texts:'),
      )
      expect(above(wrapper)).toContain('Card (position 1) › Text: 1\u00a0script')
      expect(above(wrapper)).not.toContain('no longer hold')
      const saved = exposed.save()
      await asked()
      answerQuestion(true)
      expect(await saved).toBe(true)
      await vi.waitFor(() => expect(above(wrapper)).toBe('The texts no longer hold anything that is not allowed.'))
    })

    it('neither asks nor sends the text while the save carries another field only', async () => {
      withBlocks()
      const { wrapper, exposed } = await open()
      await wrapper.get('[data-field-key="name"] input').setValue('Two')
      expect(await exposed.save()).toBe(true)
      expect(currentQuestion()).toBeNull()
      expect(sent).toEqual([{ name: 'Two' }])
    })

    it('lists the texts from top to bottom, whatever takes the content out, and asks about a value without a field after them', async () => {
      withBlocks()
      record = {
        ...record,
        body: [
          { id: 'b1', type: 'card', props: { text: SCRIPTED, gone: 'Pier' } },
          { id: 'b2', type: 'card', props: { text: TABLE } },
        ],
      }
      const { wrapper, exposed, editorOf } = await open()
      await wrapper.get('[data-block-id="b2"] .block-tree__node-label').trigger('click')
      await vi.waitFor(() => expect(wrapper.find('[data-field-key="text"] .ProseMirror').text()).not.toBe(''))
      editorOf('text').commands.insertContentAt(1, 'x')
      const saved = exposed.save()
      const question = await asked()
      expect(question.match(/Card \(position \d\)(?: › Text)?: [^.]*\./g)).toEqual([
        'Card (position 1) › Text: 1\u00a0script.',
        'Card (position 2) › Text: 1\u00a0table.',
      ])
      answerQuestion(true)
      await vi.waitFor(() =>
        expect(currentQuestion()?.question.text).toContain('There is no field for 1 value any more.'),
      )
      expect(await asked()).toContain('Card (position 1): Gone “Pier”.')
      answerQuestion(false)
      expect(await saved).toBe(false)
    })

    it('gives each cause where one text loses what the editor cannot keep and another what is not allowed', async () => {
      withBlocks()
      record = { ...record, bio: TABLE }
      const { wrapper, exposed, editorOf } = await open()
      editorOf('bio').commands.insertContentAt(1, 'x')
      await wrapper.get('[data-block-id="b2"] .block-tree__node-label').trigger('click')
      await vi.waitFor(() => expect(wrapper.find('[data-field-key="text"] .ProseMirror').text()).toBe('Gate'))
      editorOf('text').commands.insertContentAt(1, 'x')
      const saved = exposed.save()
      const question = await asked()
      expect(question).toContain('The editor cannot keep it, or it is not allowed in texts.')
      expect(question).toContain('Biography: 1\u00a0table.')
      expect(question).toContain('Card (position 1) › Text: 1\u00a0script.')
      answerQuestion(false)
      expect(await saved).toBe(false)
    })
  })
})
