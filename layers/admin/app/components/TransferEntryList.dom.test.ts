import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it } from 'vitest'
import type { AdminSchema, TransferReportItem } from '#kestrel-admin/types/api'
import { boundaryCast } from '#kestrel/cast'
import { en } from '#kestrel-admin/i18n/en'
import { interpolate } from '#kestrel-admin/i18n/translate'
import { useSchema } from '../composables/useSchema'
import { holdSystemManager } from '../utils/reason-text'
import TransferEntryList from './TransferEntryList.vue'

const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [
    {
      name: 'settings',
      mode: 'single',
      translatable: true,
      routed: false,
      published: false,
      hasSlug: false,
      seo: false,
      status: false,
      layoutField: false,
      blocks: { enabled: false },
      editor: 'fields',
      nav: false,
      placement: 'rail',
      fields: {},
      capabilities: {},
    },
  ],
  features: [],
  capabilities: {},
}

function item(changes: Partial<TransferReportItem>): TransferReportItem {
  return {
    entry: 1,
    area: 'content',
    collection: 'pages',
    locale: 'en',
    label: 'Contact',
    check: 'changed',
    outcome: 'skipped',
    reason: null,
    failure: null,
    notes: [],
    problems: {},
    attempts: 1,
    passes: ['check', 'import'],
    sourceId: null,
    targetId: null,
    overwrite: null,
    ...changes,
  }
}

const areaOf = (area: string) => (area === 'content.settings' ? 'Site settings' : 'Pages')
let unregister: (() => void) | null = null

afterEach(() => {
  unregister?.()
  unregister = null
  useSchema().clear()
})

describe('TransferEntryList', () => {
  it('names an entry of a single collection after the collection, with its area and reason like any other entry', async () => {
    unregister = registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema })
    await useSchema().load()
    const wrapper = await mountSuspended(TransferEntryList, {
      props: {
        items: [item({ collection: 'settings', label: null, locale: 'de', outcome: null, check: 'changed' })],
        total: 1,
        areaOf,
      },
    })
    expect(wrapper.find('.transfer-entries__title').text()).toBe('Site settings (DE)')
    expect(wrapper.text()).not.toContain(en['transfer.entry.untitled'])
    expect(wrapper.find('.transfer-entries__area').text()).toBe('Site settings')
    expect(wrapper.find('.transfer-entries__reason').text()).toBe(en['transfer.reason.changed'])
    wrapper.unmount()
  })

  it.each([
    ['who may manage the system', true, 1],
    ['anybody else', false, 0],
  ])(
    'words a field the import refused without a known reason, and gives the server text to %s',
    async (_who, manager, shown) => {
      holdSystemManager(manager)
      const refused = item({
        outcome: 'failed',
        failure: { code: 'VALIDATION', fields: [{ field: 'title', message: 'is reserved by the house style' }] },
      })
      const wrapper = await mountSuspended(TransferEntryList, { props: { items: [refused], total: 1, areaOf } })

      expect(wrapper.find('.transfer-entries__reason .ui-message-lines__message').text()).toContain(
        en['validation.refused'],
      )
      expect(wrapper.find('.transfer-entries__reason .ui-message-lines__message').text()).not.toContain('house style')
      expect(wrapper.findAll('.server-message')).toHaveLength(shown)
      if (manager) expect(wrapper.find('.server-message').text()).toContain('title: is reserved by the house style')
      expect(wrapper.find('.transfer-entries__reason').text().includes(en['reason.details.editor'])).toBe(!manager)
      holdSystemManager(false)
      wrapper.unmount()
    },
  )

  it.each([true, false])(
    'says which language keeps an entry from going online and what to do, without the server text (manager: %s)',
    async (manager) => {
      holdSystemManager(manager)
      const refused = item({
        outcome: 'failed',
        reason: 'differs',
        failure: {
          code: 'VALIDATION',
          reason: 'incomplete',
          fields: [
            {
              field: 'slug',
              message: 'publishing in "en" needs the required translated fields',
              reason: 'translationIncomplete',
              locale: 'en',
            },
          ],
        },
      })
      const wrapper = await mountSuspended(TransferEntryList, { props: { items: [refused], total: 1, areaOf } })

      const reason = wrapper.find('.transfer-entries__reason').text()
      expect(reason).toContain(en['languageRefusal.incomplete'].replace('{locales}', 'EN'))
      expect(reason).toContain(en['languageRefusal.incomplete.fix'].replace('{locales}', 'EN'))
      expect(reason).not.toMatch(/publishing in|Slug:/)
      expect(wrapper.findAll('.server-message')).toHaveLength(0)
      holdSystemManager(false)
      wrapper.unmount()
    },
  )

  it('says in one line how many hidden blocks kept an entry from being replaced', async () => {
    const skipped = item({
      reason: 'hidden-blocks',
      problems: {
        hiddenBlocks: [
          { field: 'body', count: 2 },
          { field: 'aside', count: 1 },
        ],
      },
    })
    const wrapper = await mountSuspended(TransferEntryList, { props: { items: [skipped], total: 1, areaOf } })
    const reasons = wrapper.findAll('.transfer-entries__reason').map((line) => line.text())
    expect(reasons).toEqual([en['transfer.entry.hiddenBlocksKept_other'].replace('{n}', '3')])
    wrapper.unmount()
  })

  it('says that an entry whose hidden blocks could not be counted was not replaced', async () => {
    const skipped = item({ reason: 'hidden-blocks', problems: { hiddenBlocks: [{ field: 'body', count: null }] } })
    const wrapper = await mountSuspended(TransferEntryList, { props: { items: [skipped], total: 1, areaOf } })
    expect(wrapper.findAll('.transfer-entries__reason').map((line) => line.text())).toEqual([
      en['transfer.entry.hiddenBlocksUnknownKept'],
    ])
    wrapper.unmount()
  })
})

describe('TransferEntryList for the texts of a file', () => {
  const kept = (field: string, value: string, written: string) => ({
    reason: 'text-kept',
    document: 'm1',
    locale: 'de',
    field,
    value,
    written,
  })
  const lines = async (changes: Partial<TransferReportItem>) => {
    const wrapper = await mountSuspended(TransferEntryList, {
      props: {
        items: [
          item({ area: 'details', collection: null, locale: 'de', label: 'garden.jpg', check: 'new', ...changes }),
        ],
        total: 1,
        areaOf,
      },
    })
    const found = [...wrapper.findAll('.transfer-entries__reason'), ...wrapper.findAll('.fix-line')].map((line) =>
      line.text(),
    )
    wrapper.unmount()
    return found
  }
  const line = (field: string, value: string, written: string) =>
    en['transfer.note.textKept'].replace('{field}', field).replace('{value}', value).replace('{written}', written)
  const fix = `${en['fix.label']}: ${en['transfer.note.textKept.fix']}`

  it('names each text that was kept once, next to the one of the file, and what to do once, when nothing of the entry was written', async () => {
    expect(
      await lines({
        outcome: 'skipped',
        reason: 'text-kept',
        notes: [kept('alt', 'Garten', 'Garten im Mai'), kept('title', 'Beet', 'Rosen')],
      }),
    ).toEqual([
      line(en['mediaViewer.alt'], 'Garten', 'Garten im Mai'),
      line(en['mediaViewer.titleLabel'], 'Beet', 'Rosen'),
      fix,
    ])
  })

  it('names the kept text of an entry whose other texts were written', async () => {
    expect(await lines({ outcome: 'updated', notes: [kept('description', 'Rosen', 'Tulpen')] })).toEqual([
      line(en['mediaViewer.descriptionLabel'], 'Rosen', 'Tulpen'),
      fix,
    ])
  })

  it('words the reason alone when the report holds no note', async () => {
    expect(await lines({ outcome: 'skipped', reason: 'text-kept' })).toEqual([en['transfer.reason.text-kept']])
  })
})

describe('TransferEntryList for the framing of an image', () => {
  const note = { reason: 'framing-kept', document: 'm1', field: 'framing' }
  const lines = async (changes: Partial<TransferReportItem>) => {
    const wrapper = await mountSuspended(TransferEntryList, {
      props: {
        items: [item({ area: 'framing', collection: null, label: 'garden.jpg', check: 'new', ...changes })],
        total: 1,
        areaOf,
      },
    })
    const found = [...wrapper.findAll('.transfer-entries__reason'), ...wrapper.findAll('.fix-line')].map((line) =>
      line.text(),
    )
    wrapper.unmount()
    return found
  }

  it('says once that the focus and crops of the file were not taken over, and what to do', async () => {
    expect(await lines({ outcome: 'skipped', reason: 'framing-kept', notes: [note] })).toEqual([
      en['transfer.reason.framing-kept'],
      `${en['fix.label']}: ${en['transfer.note.framingKept.fix']}`,
    ])
  })

  it('words the reason alone when the report holds no note', async () => {
    expect(await lines({ outcome: 'skipped', reason: 'framing-kept' })).toEqual([en['transfer.reason.framing-kept']])
  })
})

describe('TransferEntryList for imported entries', () => {
  it('says that an entry was imported with references that point at nothing, and in which fields', async () => {
    const imported = item({
      outcome: 'created',
      check: 'new',
      problems: {
        missing: [{ field: 'cover', id: 'lost', target: 'media', via: 'field' }],
        broken: [
          { field: 'body', id: 'gone', target: 'pages', via: 'body' },
          { field: 'body', id: 'gone too', target: 'pages', via: 'body' },
        ],
      },
    })
    const wrapper = await mountSuspended(TransferEntryList, { props: { items: [imported], total: 1, areaOf } })
    expect(wrapper.findAll('.transfer-entries__reason').map((line) => line.text())).toEqual([
      en['transfer.entry.brokenImported'],
      'Fields: Cover, Body',
    ])
    wrapper.unmount()
  })
})

describe('TransferEntryList for an entry whose run ended without a result', () => {
  it.each([
    ['cancelled', { outcome: 'cancelled' as const, reason: 'no-outcome' }],
    ['failed', { outcome: 'failed' as const, reason: null, failure: { code: 'TRANSIENT', reason: 'no-outcome' } }],
  ])('says of a %s entry that it may have been written and to check it', async (_case, changes) => {
    const wrapper = await mountSuspended(TransferEntryList, { props: { items: [item(changes)], total: 1, areaOf } })

    expect(wrapper.find('.transfer-entries__reason').text()).toBe(en['transfer.reason.no-outcome'])
    expect(wrapper.find('.fix-line').text()).toContain(en['transfer.reason.no-outcome.fix'])
    wrapper.unmount()
  })

  it('asks only to check the links of an entry whose run lost its way completing them', async () => {
    const wrapper = await mountSuspended(TransferEntryList, {
      props: {
        items: [item({ outcome: 'failed', failure: { code: 'TRANSIENT', reason: 'links-no-outcome' } })],
        total: 1,
        areaOf,
      },
    })

    expect(wrapper.find('.transfer-entries__reason').text()).toBe(en['transfer.reason.links-no-outcome'])
    expect(wrapper.find('.fix-line').text()).toContain(en['transfer.reason.links-no-outcome.fix'])
    wrapper.unmount()
  })

  it('says nothing about writing for an entry whose check ended without a result', async () => {
    const wrapper = await mountSuspended(TransferEntryList, {
      props: { items: [item({ outcome: null, check: 'invalid', reason: 'no-outcome' })], total: 1, areaOf },
    })

    expect(wrapper.find('.transfer-entries__reason').text()).toBe(en['transfer.reason.no-outcome.check'])
    wrapper.unmount()
  })
})

describe('TransferEntryList for entries with empty required fields', () => {
  const problems = (action: 'offline' | 'skip') => ({
    incomplete: { action, total: 2, gaps: [{ locale: 'en', paths: ['/title', '/body/0/props/heading'], total: 2 }] },
  })
  const plan = (
    action: 'write' | 'replace' | 'skip',
    reason: string | null = null,
    requires: ('includeBroken' | 'removeHiddenBlocks')[] = [],
  ) => ({ action, reason, requires })
  const lines = async (
    changes: Partial<TransferReportItem>,
    conflictMode: 'skip' | 'overwrite' = 'skip',
    includeBroken = false,
  ) => {
    const overwrite = plan(changes.check === 'new' ? 'write' : 'replace')
    const wrapper = await mountSuspended(TransferEntryList, {
      props: {
        items: [item({ overwrite, ...changes })],
        total: 1,
        areaOf,
        choice: { conflictMode, includeBroken, removeHiddenBlocks: false, removeUndeclared: false },
      },
    })
    const found = wrapper.findAll('.transfer-entries__reason').map((line) => line.text())
    wrapper.unmount()
    return found
  }
  const filled = (key: keyof typeof en, params: Record<string, string>) =>
    Object.entries(params).reduce<string>((text, [name, value]) => text.replace(`{${name}}`, value), en[key])
  const places = 'Title, Block (position 1) › Heading'

  it('says before the import what happens to the entry and which fields are empty', async () => {
    expect(await lines({ outcome: null, check: 'new', problems: problems('offline') })).toEqual([
      filled('transfer.entry.incompleteWillBeOffline', { places }),
    ])
    expect(await lines({ outcome: null, check: 'new', problems: problems('skip') })).toEqual([
      filled('transfer.entry.incompleteWillSkip', { places }),
    ])
  })

  it('words an entry that exists already by the chosen conflict mode', async () => {
    const found = async (mode: 'skip' | 'overwrite', action: 'offline' | 'skip') =>
      (await lines({ outcome: null, check: 'changed', problems: problems(action) }, mode)).at(-1)
    expect(await found('overwrite', 'offline')).toBe(filled('transfer.entry.incompleteWillBeOffline', { places }))
    expect(await found('skip', 'offline')).toBe(filled('transfer.entry.incompleteIfReplacedOffline', { places }))
    expect(await found('skip', 'skip')).toBe(filled('transfer.entry.incompleteIfReplacedSkip', { places }))
  })

  it.each([
    ['its address is taken', { check: 'conflict' as const, overwrite: plan('skip', 'path') }],
    ['its document is not imported', { check: 'new' as const, overwrite: plan('skip', 'parent-not-imported') }],
    ['the check gives no plan', { check: 'invalid' as const, overwrite: null }],
  ])('says nothing about empty fields where %s', async (_case, changes) => {
    for (const mode of ['skip', 'overwrite'] as const) {
      expect((await lines({ outcome: null, problems: problems('offline'), ...changes }, mode)).join(' ')).not.toContain(
        places,
      )
    }
  })

  it('says what happens to an entry with a dead link and a gap only once the links are included', async () => {
    const changes = {
      outcome: null,
      check: 'new' as const,
      overwrite: plan('write', null, ['includeBroken']),
      problems: {
        ...problems('offline'),
        broken: [{ field: 'related', id: 'gone', target: 'pages', via: 'field' as const }],
      },
    }
    expect((await lines(changes, 'skip', false)).join(' ')).not.toContain(places)
    expect(await lines(changes, 'skip', true)).toContain(filled('transfer.entry.incompleteWillBeOffline', { places }))
  })

  it.each([
    [
      'its document is not imported',
      { check: 'new' as const, overwrite: plan('skip', 'parent-not-imported') },
      'transfer.parentNotImported.willSkip' as const,
    ],
    [
      'its document needs the links',
      { check: 'new' as const, overwrite: plan('write', null, ['includeBroken']) },
      'transfer.parentNotImported.willSkip' as const,
    ],
    [
      'its address is taken',
      { check: 'new' as const, overwrite: plan('skip', 'path') },
      'transfer.reason.path' as const,
    ],
  ])('gives a reason for an entry that stays out because %s', async (_case, changes, key) => {
    expect(await lines({ outcome: null, ...changes }, 'skip')).toEqual([en[key]])
  })

  it('words a translation left out with its document after the import', async () => {
    expect(await lines({ outcome: 'skipped', reason: 'parent-not-imported' })).toEqual([
      en['transfer.parentNotImported.skipped'],
    ])
    expect(await lines({ outcome: 'skipped', reason: 'parent-not-imported', area: 'media' })).toEqual([
      en['transfer.reason.parent-not-imported'],
    ])
  })

  it('says first that the entry exists where the stored one stays for its empty fields', async () => {
    const broken = [{ field: 'related', id: 'gone', target: 'pages', via: 'field' as const }]
    const found = await lines(
      {
        outcome: null,
        check: 'changed',
        overwrite: plan('skip', 'incomplete'),
        problems: { ...problems('skip'), broken },
      },
      'skip',
    )
    expect(found[0]).toBe(en['transfer.reason.changed'])
  })

  it('takes a planned skip for the gaps as not imported', async () => {
    const skipped = (check: 'new' | 'changed', mode: 'skip' | 'overwrite') =>
      lines({ outcome: null, check, overwrite: plan('skip', 'incomplete'), problems: problems('skip') }, mode)
    expect((await skipped('new', 'skip')).at(-1)).toBe(filled('transfer.entry.incompleteWillSkip', { places }))
    expect((await skipped('changed', 'overwrite')).at(-1)).toBe(filled('transfer.entry.incompleteWillSkip', { places }))
    expect((await skipped('changed', 'skip')).at(-1)).toBe(
      filled('transfer.entry.incompleteIfReplacedSkip', { places }),
    )
  })

  it('names both states of an entry written offline whose gaps the check did not name', async () => {
    const note = {
      document: 'd',
      locale: 'en',
      reason: 'incomplete',
      field: 'status',
      value: 'published',
      written: 'draft',
    }
    expect(await lines({ outcome: 'created', notes: [note], problems: {} })).toEqual([
      filled('transfer.note.incomplete', { value: 'Published', written: 'Draft' }),
    ])
  })

  it('gives broken links as the reason only where the chosen conflict mode would replace the entry', async () => {
    const found = async (mode: 'skip' | 'overwrite') =>
      (
        await lines(
          {
            outcome: null,
            check: 'changed',
            reason: 'broken-reference',
            overwrite: plan('replace', null, ['includeBroken']),
            problems: { broken: [{ field: 'related', id: 'gone', target: 'pages', via: 'field' }] },
          },
          mode,
        )
      )[0]
    expect(await found('overwrite')).toBe(en['transfer.reason.broken-reference'])
    expect(await found('skip')).toBe(en['transfer.reason.changed'])
  })

  it('names the fields that refer to nothing before the import, and nothing of them for an entry that stays', async () => {
    const missing = { missing: [{ field: 'cover', id: 'lost', target: 'media', via: 'field' as const }] }
    const found = (check: 'new' | 'changed') =>
      lines({ outcome: null, check, overwrite: plan('write', null, ['includeBroken']), problems: missing }, 'skip')
    expect(await found('new')).toEqual([en['transfer.reason.broken-reference'], 'Fields: Cover'])
    expect((await found('changed')).join(' ')).not.toContain('Cover')
    expect(await lines({ outcome: 'skipped', reason: 'broken-reference', problems: missing })).toEqual([
      en['transfer.reason.broken-reference'],
      'Fields: Cover',
    ])
  })

  it('says as which state it was imported instead of the one in the file', async () => {
    const note = {
      document: 'd',
      locale: 'en',
      reason: 'incomplete',
      field: 'status',
      value: 'published',
      written: 'draft',
    }
    expect(await lines({ outcome: 'created', notes: [note], problems: problems('offline') })).toEqual([
      filled('transfer.entry.incompleteImported', { value: 'Published', written: 'Draft', places }),
    ])
  })

  it('says why an entry was not written and that the stored one stays', async () => {
    expect(
      await lines({ outcome: 'skipped', reason: 'incomplete', check: 'changed', problems: problems('skip') }),
    ).toEqual([filled('transfer.entry.incompleteSkippedKept', { places })])
    expect(await lines({ outcome: 'skipped', reason: 'incomplete', check: 'new', problems: problems('skip') })).toEqual(
      [filled('transfer.entry.incompleteSkipped', { places })],
    )
  })
})

it('says what is left out of an entry before the import as to come, and in the report as done', async () => {
  const problems = { undeclaredInFile: { places: [], total: 2, unhidden: 0 } }
  const choice = {
    conflictMode: 'overwrite' as const,
    includeBroken: false,
    removeHiddenBlocks: false,
    removeUndeclared: true,
  }
  const wrapper = await mountSuspended(TransferEntryList, {
    props: { items: [item({ outcome: null, check: 'new', problems })], total: 1, areaOf, choice },
  })
  expect(wrapper.text()).toContain(interpolate(en['transfer.entry.undeclaredLeavingOut_other'], { n: 2 }))
  await wrapper.setProps({ items: [item({ outcome: 'created', check: 'new', problems })], choice: undefined })
  expect(wrapper.text()).toContain(interpolate(en['transfer.entry.undeclaredLeftOut_other'], { n: 2 }))
  expect(wrapper.text()).not.toContain(interpolate(en['transfer.entry.undeclaredLeavingOut_other'], { n: 2 }))
  wrapper.unmount()
})

it('names what an import corrected in an entry, with how many more there are', async () => {
  const note = (over: object) =>
    boundaryCast<TransferReportItem['notes'][number]>(
      { reason: 'corrected', document: 'd1', changes: ['edge-white-space'], ...over },
      'json',
    )
  const account = item({
    area: 'users',
    collection: null,
    locale: null,
    label: 'carla',
    outcome: 'created',
    check: 'new',
    notes: [
      note({ path: '/username' }),
      note({ reason: 'corrected-more', total: 9, counts: { 'edge-white-space': 9 } }),
    ],
  })
  const wrapper = await mountSuspended(TransferEntryList, { props: { items: [account], total: 1, areaOf } })
  const lines = wrapper.findAll('.transfer-entries__reason .ui-message-lines > span').map((line) => line.text())
  expect(lines).toEqual([
    en['corrections.importLead'],
    `${en['users.colUsername']}: ${en['corrections.edgeWhiteSpace']}`,
    'and 8 more',
    'All together: spaces ×9.',
  ])
  expect(wrapper.text()).not.toContain(en['transfer.note.other'])
  await wrapper.setProps({ correctedOnly: true })
  expect(wrapper.findAll('.transfer-entries__reason .ui-message-lines > span').map((line) => line.text())).toEqual(
    lines.slice(1),
  )
  wrapper.unmount()
})
