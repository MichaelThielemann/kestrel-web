import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { computed, nextTick, type ComponentPublicInstance } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema, RevisionDetail, RevisionSummary } from '#kestrel-admin/types/api'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import fullAccessSchemaFixture from '#kestrel-core/server/__fixtures__/admin-schema.json'
import type { RestoreBaseline } from '../utils/revision-restore'
import { blockPropDiffs } from '../utils/revision-value-diff'
import type { WordOp } from '../utils/revision-word-diff'
import PageHistory from './PageHistory.vue'
import PageHistoryDetails from './PageHistoryDetails.vue'
import PageHistoryCompare from './PageHistoryCompare.vue'
import PageHistoryPreview from './PageHistoryPreview.vue'
import PageHistoryValueDiff from './PageHistoryValueDiff.vue'
import PageHistoryWords from './PageHistoryWords.vue'

const schema = boundaryCast<AdminSchema>(fullAccessSchemaFixture, 'json')
mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

const field = (type: string, options?: Record<string, unknown>): SerializedField => ({
  type,
  required: false,
  unique: false,
  ...(options ? { options } : {}),
})

describe('PageHistoryWords', () => {
  it('marks added and removed text by underline and strike-through elements with a spoken label', async () => {
    const ops: WordOp[] = [
      { kind: 'same', text: 'The ' },
      { kind: 'removed', text: 'old' },
      { kind: 'added', text: 'new' },
      { kind: 'same', text: ' text' },
    ]
    const wrapper = await mountSuspended(PageHistoryWords, { props: { ops } })
    expect(wrapper.find('ins').text()).toBe(`${en['revisions.wordAddedStart']}new${en['revisions.wordEnd']}`)
    expect(wrapper.find('del').text()).toBe(`${en['revisions.wordRemovedStart']}old${en['revisions.wordEnd']}`)
    expect(
      wrapper
        .text()
        .replace(en['revisions.wordAddedStart'], '')
        .replace(en['revisions.wordRemovedStart'], '')
        .replaceAll(en['revisions.wordEnd'], ''),
    ).toBe('The oldnew text')
  })
})

describe('PageHistoryWords folding', () => {
  const long = (prefix: string): string => Array.from({ length: 40 }, (_, i) => `${prefix}${i}`).join(' ')
  const ops: WordOp[] = [
    { kind: 'same', text: `${long('a')} ` },
    { kind: 'removed', text: 'old' },
    { kind: 'added', text: 'new' },
    { kind: 'same', text: ` ${long('b')}` },
  ]

  it('folds long unchanged text behind buttons that open it from the keyboard', async () => {
    const wrapper = await mountSuspended(PageHistoryWords, { props: { ops }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    const buttons = wrapper.findAll('button')
    expect(buttons).toHaveLength(2)
    expect(wrapper.text()).not.toContain('a0 ')
    expect(wrapper.text()).toContain('a39')
    expect(buttons[0]?.attributes('type')).toBe('button')
    const first = buttons[0]?.element
    first?.focus()
    expect(document.activeElement).toBe(first)
    await buttons[0]?.trigger('click')
    await nextTick()
    expect(wrapper.text()).toContain('a0 ')
    expect(document.activeElement?.getAttribute('data-fold')).toBe('0')
    expect(wrapper.findAll('button')).toHaveLength(1)
  })

  it('keeps the whitespace around a change outside the mark and puts the removed and added text side by side', async () => {
    const wrapper = await mountSuspended(PageHistoryWords, {
      props: {
        ops: [
          { kind: 'same', text: 'to' },
          { kind: 'added', text: ' the team ' },
          { kind: 'same', text: 'now' },
        ],
      },
    })
    expect(wrapper.find('ins').text()).not.toMatch(/^\s|\s$/)
    expect(wrapper.text()).toBe(`to ${en['revisions.wordAddedStart']}the team${en['revisions.wordEnd']} now`)
  })
})

describe('PageHistoryCompare', () => {
  const rowFields = { title: field('text'), body: field('richtext') }
  const fieldDefs = { title: field('text'), slides: field('repeater', { fields: rowFields }), count: field('number') }
  const baseProps = {
    fieldKeys: ['title', 'slides', 'count'],
    fieldLabels: { title: 'Title', slides: 'Slides', count: 'Count' },
    fieldDefs,
    blocksField: '',
    against: 'version' as const,
    locale: 'en',
    fromLabel: 'Monday',
    toLabel: 'Tuesday',
  }

  async function show(snapshot: Record<string, unknown> | null, values: Record<string, unknown>) {
    const wrapper = await mountSuspended(PageHistoryCompare, { props: { ...baseProps, snapshot, values } })
    onTestFinished(() => wrapper.unmount())
    return wrapper
  }

  it('shows a word diff for a text field, a whole-value pair for a number and the changed rows of a repeater', async () => {
    const wrapper = await show(
      {
        title: 'Old title',
        count: 1,
        slides: [
          { title: 'One', body: '<p>a</p>' },
          { title: 'Two', body: '<p>b</p>' },
        ],
      },
      {
        title: 'New title',
        count: 2,
        slides: [
          { title: 'One', body: '<p>a</p>' },
          { title: 'Two edited', body: '<p>b</p>' },
        ],
      },
    )
    expect(wrapper.text()).toContain('Monday')
    expect(wrapper.find('ins').exists()).toBe(true)
    expect(wrapper.findAll('dt').map((node) => node.text())).toEqual([
      en['revisions.diffBefore'],
      en['revisions.diffAfter'],
    ])
    expect(wrapper.text()).toContain(en['revisions.diffRowChanged'].replace('{n}', '2'))
    expect(wrapper.text()).toContain(en['revisions.diffRowsUnchanged_one'])
  })

  it('words block changes as before and after', async () => {
    const block = (id: string) => ({ id, type: 'hero', props: {} })
    const wrapper = await mountSuspended(PageHistoryCompare, {
      props: {
        ...baseProps,
        fieldKeys: ['body'],
        fieldLabels: { body: 'Body' },
        blocksField: 'body',
        snapshot: { body: [block('a'), block('b')] },
        values: { body: [block('a')] },
      },
    })
    onTestFinished(() => wrapper.unmount())
    expect(wrapper.text()).toContain(en['revisions.differencesBlockRemoved'])
    expect(wrapper.text()).not.toContain(en['revisions.compareBlockRemoved'])
  })

  it('tells a block field the version does not store from an emptied one, without naming the default of today', async () => {
    const hero = (props: Record<string, unknown>) => ({
      body: [{ id: 'a', type: 'hero', props: { heading: 'Welcome', ...props } }],
    })
    const wrapper = await mountSuspended(PageHistoryCompare, {
      props: {
        ...baseProps,
        fieldKeys: ['body'],
        fieldLabels: { body: 'Body' },
        blocksField: 'body',
        snapshot: hero({}),
        values: hero({ accent: null }),
      },
    })
    onTestFinished(() => wrapper.unmount())
    expect(wrapper.text()).toContain('Accent colour')
    expect(wrapper.findAll('dd').map((node) => node.text())).toEqual([
      en['revisions.valueNotStored'],
      en['editor.conflictValueEmpty'],
    ])
    expect(wrapper.text()).not.toContain('#2266cc')
  })

  it('shows the old and the new alias of each block, and no aliases that did not change', async () => {
    const body = [
      { id: 'a', type: 'hero', props: {} },
      { id: 'b', type: 'hero', props: {} },
    ]
    const mount = async (before: unknown, after: unknown) => {
      const wrapper = await mountSuspended(PageHistoryCompare, {
        props: {
          ...baseProps,
          fieldKeys: ['body', 'blockAliases'],
          fieldLabels: { blockAliases: 'Block aliases' },
          blocksField: 'body',
          snapshot: { body, blockAliases: before },
          values: { body, blockAliases: after },
        },
      })
      onTestFinished(() => wrapper.unmount())
      return wrapper
    }
    const wrapper = await mount({ en: { a: 'Intro', b: 'Team' } }, { en: { b: 'People' } })
    expect(wrapper.findAll('.history-compare__label').map((node) => node.text())).toEqual(['Block aliases'])
    expect(
      wrapper
        .findAll('.history-compare__prop')
        .map((node) => [
          node.get('.history-compare__prop-label').text(),
          ...node.findAll('dd').map((value) => value.text()),
        ]),
    ).toEqual([
      ['Hero 1', 'Intro', en['editor.conflictValueEmpty']],
      ['Hero 2', 'Team', 'People'],
    ])
    expect((await mount(null, { en: {} })).text()).toContain(en['revisions.differencesNone'])
  })

  it('shows the whole text and every row of a block field the other version does not store', async () => {
    const long = Array.from({ length: 80 }, (_, i) => `word${i}`).join(' ')
    const definitions: Record<string, SerializedField> = {
      text: { ...field('text'), default: 'News' },
      list: { ...field('repeater', { fields: { title: field('text') } }), default: [{ title: 'News' }] },
    }
    const props = { text: long, list: [{ title: 'One' }, { title: 'Two' }] }
    for (const [notStored, before, after] of [
      ['after', props, {}],
      ['before', {}, props],
    ] as const) {
      const changes =
        blockPropDiffs([{ id: 'a', type: 'notice', props: before }], [{ id: 'a', type: 'notice', props: after }], {
          notice: definitions,
        }).a ?? []
      expect(changes.map((change) => change.name)).toEqual(['text', 'list'])
      const [words, rows] = await Promise.all(
        changes.map((change) =>
          mountSuspended(PageHistoryValueDiff, { props: { diff: change.diff, field: definitions[change.name] } }),
        ),
      )
      onTestFinished(() => {
        words?.unmount()
        rows?.unmount()
      })
      for (const wrapper of [words, rows]) {
        expect(wrapper?.findAll('.value-diff > dl dt').map((node) => node.text())).toEqual([
          en[notStored === 'before' ? 'revisions.diffBefore' : 'revisions.diffAfter'],
        ])
        expect(wrapper?.findAll('.value-diff > dl dd').map((node) => node.text())).toEqual([
          en['revisions.valueNotStored'],
        ])
        expect(wrapper?.text()).not.toContain('News')
      }
      expect(words?.find(notStored === 'before' ? 'ins' : 'del').text()).toContain(long)
      expect(rows?.findAll('.value-diff__row')).toHaveLength(2)
      expect(rows?.text()).toContain('One')
      expect(rows?.text()).toContain('Two')
    }
  })

  it('names the fields one of the versions does not have, and no change of them', async () => {
    const wrapper = await show({ title: 'Old', slides: [{ title: 'One' }] }, { title: 'New', count: 3 })
    expect(wrapper.findAll('.history-compare__label').map((label) => label.text())).toEqual(['Title'])
    expect(wrapper.text()).toContain('Not in the version of Monday: Count')
    expect(wrapper.text()).toContain('Not in the version of Tuesday: Slides')
    const alone = await show({ title: 'Old' }, { title: 'Old', count: 3 })
    expect(alone.text()).toContain('Not in the version of Monday: Count')
    expect(alone.text()).not.toContain(en['revisions.differencesNone'])
    expect(alone.text()).not.toContain(en['revisions.differencesLegend'])
  })

  it('says so when both versions are equal', async () => {
    const wrapper = await show({ title: 'Same' }, { title: 'Same' })
    expect(wrapper.text()).toContain(en['revisions.differencesNone'])
    expect(wrapper.find('ins').exists()).toBe(false)
  })

  it('says so when the version carries no content', async () => {
    const wrapper = await show(null, { title: 'Same' })
    expect(wrapper.text()).toContain(en['revisions.noSnapshot'])
  })

  it('wraps a very long word diff instead of overflowing', async () => {
    const long = Array.from({ length: 800 }, (_, i) => `word${i}`).join(' ')
    const wrapper = await show({ title: long }, { title: `${long} tail` })
    expect(wrapper.find('ins').text()).toContain('tail')
    expect(wrapper.html()).toContain('history-words')
  })
})

describe('PageHistoryPreview', () => {
  const props = {
    revisionId: 'r9',
    documentId: 'p1',
    collection: 'pages',
    locale: 'en',
    blocksField: 'body',
    fieldKeys: ['title', 'body'],
  }

  it('publishes the stored content under its own key and leaves the editor key alone', async () => {
    window.sessionStorage.setItem('kestrel:preview:p1', 'editor')
    const wrapper = await mountSuspended(PageHistoryPreview, {
      props: { ...props, snapshot: { title: 'Old', body: [{ id: 'a', type: 'text', props: {} }] } },
    })
    const stored = window.sessionStorage.getItem('kestrel:preview:p1~r9')
    expect(stored).not.toBeNull()
    expect(
      boundaryCast<{ document: { title: string }; readOnly: boolean }>(JSON.parse(stored ?? '{}'), 'json').document
        .title,
    ).toBe('Old')
    expect(boundaryCast<{ readOnly: boolean }>(JSON.parse(stored ?? '{}'), 'json').readOnly).toBe(true)
    expect(window.sessionStorage.getItem('kestrel:preview:p1')).toBe('editor')
    expect(wrapper.find('iframe').attributes('src')).toBe('/_preview/p1~r9?embed=1')
    expect(wrapper.text()).toContain(en['revisions.previewLoading'])
    await wrapper.find('iframe').trigger('load')
    expect(wrapper.text()).not.toContain(en['revisions.previewLoading'])
    wrapper.unmount()
    expect(window.sessionStorage.getItem('kestrel:preview:p1~r9')).toBeNull()
    window.sessionStorage.removeItem('kestrel:preview:p1')
  })

  it('sandboxes the frame and keeps links in it from navigating', async () => {
    const wrapper = await mountSuspended(PageHistoryPreview, {
      props: { ...props, snapshot: { title: 'Old', body: [] } },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    const frame = wrapper.find('iframe')
    expect(frame.attributes('sandbox')).toBe('allow-same-origin allow-scripts')
    const inner = boundaryCast<HTMLIFrameElement>(frame.element, 'host').contentDocument
    if (!inner) throw new Error('the frame has no document')
    inner.write('<a id="out" href="#elsewhere">out</a>')
    await frame.trigger('load')
    const anchor = inner.getElementById('out')
    if (!anchor) throw new Error('the link is missing')
    const click = new MouseEvent('click', { bubbles: true, cancelable: true })
    anchor.dispatchEvent(click)
    expect(click.defaultPrevented).toBe(true)
  })

  it('shows no frame for a version without content', async () => {
    const wrapper = await mountSuspended(PageHistoryPreview, { props: { ...props, snapshot: null } })
    expect(wrapper.find('iframe').exists()).toBe(false)
    expect(wrapper.text()).toContain(en['revisions.previewUnavailable'])
  })
})

describe('PageHistory comparing and previewing', () => {
  const unregisterAll: (() => void)[] = []
  afterEach(() => unregisterAll.splice(0).forEach((unregister) => unregister()))

  const SAVED = { slug: 'team', title: 'Team', body: [], status: 'published' }
  const baseline: RestoreBaseline = {
    savedValues: SAVED,
    fieldKeys: ['slug', 'title', 'body', 'status'],
    emptyValues: {},
    blocksField: 'body',
    workflow: { field: 'status', live: 'published' },
    startPage: { field: 'slug', slug: 'home' },
    sharedFields: [],
    redirects: true,
    delivery: true,
  }
  const summary = (id: string, createdAt: number): RevisionSummary => ({
    id,
    collection: 'pages',
    documentId: 'p1',
    locale: 'de',
    parentId: null,
    createdAt,
    author: { id: 'u1', name: 'Anna' },
    kind: 'save',
    label: null,
    status: 'published',
    live: true,
    bytes: 10,
    skipped: false,
  })

  async function open(values: Record<string, unknown>) {
    const older: RevisionDetail = { ...summary('r1', 1000), snapshot: { ...SAVED, title: 'Old title for the team' } }
    unregisterAll.push(
      registerEndpoint('/api/admin/pages/p1/revisions', {
        method: 'GET',
        handler: () => ({ items: [summary('r2', 2000), summary('r1', 1000)], total: 2, head: 'r2' }),
      }),
      registerEndpoint('/api/admin/pages/p1/revisions/r1', { method: 'GET', handler: () => older }),
      registerEndpoint('/api/admin/pages/p1/revisions/r2', {
        method: 'GET',
        handler: () => ({ ...summary('r2', 2000), snapshot: { ...SAVED, title: 'Newer title' } }),
      }),
    )
    const wrapper = await mountSuspended(PageHistory, {
      props: {
        open: true,
        collection: 'pages',
        id: 'p1',
        locale: 'de',
        canLabel: false,
        canRestore: true,
        dirty: false,
        values,
        restoreBaseline: baseline,
        fieldKeys: baseline.fieldKeys,
        fieldLabels: { title: 'Title' },
        blocksField: 'body',
        expectedUpdatedAt: 5,
      },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(document.querySelector('[data-revision="r1"]')).not.toBeNull())
    document.querySelector<HTMLElement>('[data-revision="r1"]')?.click()
    await vi.waitFor(() => expect(document.body.textContent).toContain(en['revisions.showDifferences']))
    return wrapper
  }
  const button = (label: string) =>
    [...document.querySelectorAll('button')].find((node) => node.textContent?.includes(label))

  it('opens the word diff of the version against the editor without touching the editor values', async () => {
    const values = { ...SAVED, title: 'New title for the team' }
    const before = JSON.stringify(values)
    const wrapper = await open(values)
    await vi.waitFor(() => expect(button(en['revisions.showDifferences'])?.disabled).toBe(false))
    button(en['revisions.showDifferences'])?.click()
    await vi.waitFor(() => expect(document.querySelector('.history-compare ins')).not.toBeNull())
    expect(document.querySelector('.history-compare del')?.textContent).toContain('Old')
    expect(JSON.stringify(wrapper.props('values'))).toBe(before)
    expect(wrapper.emitted('restored')).toBeUndefined()
  })

  it('compares two stored versions with each other instead of the editor', async () => {
    const values = { ...SAVED, title: 'Unsaved text in the editor' }
    const wrapper = await open(values)
    boundaryCast<ComponentPublicInstance>(wrapper.findComponent(PageHistoryDetails).vm, 'host').$emit('compareTo', 'r2')
    await vi.waitFor(() => expect(document.body.textContent).toContain(en['revisions.diffHeading']))
    await vi.waitFor(() => expect(button(en['revisions.showDifferences'])?.disabled).toBe(false))
    button(en['revisions.showDifferences'])?.click()
    await vi.waitFor(() => expect(document.querySelector('.history-compare ins')?.textContent).toContain('Newer'))
    expect(document.querySelector('.history-compare')?.textContent).not.toContain('Unsaved text')
  })

  it('previews the stored version in a frame without restoring it', async () => {
    const wrapper = await open({ ...SAVED })
    await vi.waitFor(() => expect(button(en['revisions.previewAction'])?.disabled).toBe(false))
    button(en['revisions.previewAction'])?.click()
    await vi.waitFor(() => expect(document.querySelector('iframe[src*="_preview/p1~r1"]')).not.toBeNull())
    expect(document.body.textContent).toContain(en['revisions.previewNote'])
    expect(wrapper.emitted('restored')).toBeUndefined()
  })
})

describe('a list of files in the value of a version', () => {
  it('shows each differing entry and not only how many there are', async () => {
    const wrapper = await mountSuspended(PageHistoryValueDiff, {
      props: { diff: { kind: 'value', before: ['a'], after: ['b'] }, field: field('media', { multiple: true }) },
    })
    expect(wrapper.text()).toContain(en['editor.conflictItem'].replace('{n}', '1'))
    expect(wrapper.findAll('dd').map((dd) => dd.text())).toEqual([
      en['editor.conflictDiffersEntries_one'].replace('{n}', '1').replace('{total}', '1'),
      en['account.change.reference'],
      en['account.change.reference'],
    ])
  })
})
