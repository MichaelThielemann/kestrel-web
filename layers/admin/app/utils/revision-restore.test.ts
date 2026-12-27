import type { SerializedBlock } from '#kestrel-admin/types/kestrel'
import { boundaryCast } from '#kestrel/cast'
import { describe, expect, it } from 'vitest'
import {
  blockNamer,
  fieldNames,
  hasRestoreGap,
  restoreConsequences,
  restoreProblems,
  type RestoreBaseline,
} from './revision-restore'

const LABELS = { title: 'Titel', shareImage: 'Teilen-Bild' }

describe('fieldNames', () => {
  it('prefers the field label and humanizes the rest', () => {
    expect(fieldNames(['title', 'teaserGrid'], LABELS)).toEqual(['Titel', 'Teaser Grid'])
  })

  it('reads an absent list as nothing to name', () => {
    expect(fieldNames(undefined, LABELS)).toEqual([])
  })
})

describe('hasRestoreGap', () => {
  it('is true as soon as one side of the report has an entry', () => {
    expect(hasRestoreGap({ revisionId: 'r1', dropped: [], missing: [] })).toBe(false)
    expect(hasRestoreGap({ revisionId: 'r1', dropped: ['teaser'], missing: [] })).toBe(true)
    expect(hasRestoreGap({ revisionId: 'r1', dropped: [], missing: ['layout'] })).toBe(true)
    expect(hasRestoreGap(undefined)).toBe(false)
  })
})

describe('blockNamer', () => {
  const blocks = [
    { id: 'a', type: 'hero', props: {} },
    {
      id: 'b',
      type: 'columns',
      props: {},
      slots: {
        left: [
          { id: 'c', type: 'gallery', props: {} },
          { id: 'd', type: 'gallery', props: {} },
        ],
      },
    },
  ]
  const defs = [
    {
      name: 'gallery',
      label: { en: 'Gallery', de: 'Galerie' },
      fields: { images: { label: { en: 'Pictures', de: 'Bilder' } } },
    },
    { name: 'columns', label: 'Columns', fields: {} },
  ]
  const name = (lang: string) =>
    blockNamer(blocks, boundaryCast<SerializedBlock[]>(defs, 'json'), lang, (n) => `Block ${n}`)

  it('names a nested block and its prop by the labels of their definitions in the admin language', () => {
    expect(name('de')([1, 'slots', 'left', 1], 'images')).toEqual({ block: 'Galerie 2', field: 'Bilder' })
    expect(name('en')([1, 'slots', 'left', 0], 'images')).toEqual({ block: 'Gallery 1', field: 'Pictures' })
  })

  it('falls back to the humanized type name of a block without a definition and to the position of a missing block', () => {
    expect(name('en')([0], 'headline')).toEqual({ block: 'Hero 1', field: 'Headline' })
    expect(name('en')([5], 'headline')).toEqual({ block: 'Block 6', field: '' })
  })
})

describe('restoreProblems', () => {
  it('words block problems with the position and field of the block and leaves out a repeated null complaint', () => {
    const wording = {
      message: (text: string) => (text === 'must NOT have more than 2 items' ? 'Use at most 2 items.' : text),
      missing: (target: string) => `gone from ${target}`,
      redundant: (text: string) => text === 'must be null',
      blockName: (location: readonly (string | number)[], prop: string) => ({
        block: `Block ${Number(location[location.length - 1]) + 1}`,
        field: prop[0]!.toUpperCase() + prop.slice(1),
      }),
      block: (block: string, field: string, text: string) => `${block}, ${field}: ${text}`,
      position: () => 'Blocks',
      mediaType: (accept: readonly string[], contentType: string) => `${contentType} is not ${accept.join('/')}`,
    }
    const details = {
      fields: [
        { field: 'title', message: 'must NOT have more than 2 items' },
        { field: 'shareImage', message: 'accepts only image/*; the chosen file is application/pdf' },
      ],
      refs: [
        { field: 'shareImage', to: 'media', id: 'm1', contentType: 'application/pdf', accept: ['image/*'] },
        {
          field: 'content',
          to: 'media',
          id: 'm2',
          path: [3, 'props', 'image'],
          contentType: 'application/pdf',
          accept: ['image/*'],
        },
      ],
      problems: [
        { path: '/0/props/images', message: 'must NOT have more than 2 items' },
        { path: '/0/props/images', message: 'must be null' },
        { path: '/1/props/share', message: 'must be null' },
        { path: '/', message: 'must NOT have more than 2 items' },
      ],
    }
    expect(restoreProblems(details, LABELS, wording)).toEqual([
      'Titel: Use at most 2 items.',
      'Block 1, Images: Use at most 2 items.',
      'Block 2, Share: must be null',
      'Teilen-Bild: application/pdf is not image/*',
      'Block 4, Image: application/pdf is not image/*',
    ])
  })

  it('names a problem outside a block prop by its field label, never by its pointer', () => {
    const wording = {
      message: (text: string) => (text === 'must be string' ? 'Required.' : null),
      missing: (target: string) => `gone from ${target}`,
      redundant: () => false,
      blockName: () => ({ block: '', field: '' }),
      block: () => '',
      mediaType: () => '',
      position: () => 'Blöcke',
    }
    const details = {
      problems: [
        { path: '/title', message: 'must be string' },
        { path: '$.shareImage.de', message: 'must be string' },
        { path: '/0', message: 'must be string' },
        { path: '/title', message: 'cannot be "published"' },
      ],
    }
    expect(restoreProblems(details, LABELS, wording)).toEqual([
      'Titel: Required.',
      'Teilen-Bild: Required.',
      'Blöcke: Required.',
    ])
  })

  const plain = {
    message: (text: string) => text,
    missing: (target: string) => `gone from ${target}`,
    redundant: () => false,
    blockName: () => ({ block: '', field: '' }),
    block: () => '',
    position: () => 'Blocks',
    mediaType: () => '',
  }

  it('names a file in a row by its row and field, in the document and in a block', () => {
    const wording = {
      ...plain,
      mediaType: () => 'Wrong type.',
      position: (segments: readonly string[], field?: string) => [field, ...segments].join('.'),
    }
    const file = { to: 'media', id: 'm1', contentType: 'application/pdf', accept: ['image/*'] }
    expect(
      restoreProblems(
        {
          refs: [
            { ...file, field: 'gallery', path: [2, 'photo'] },
            { ...file, field: 'content', path: [0, 'props', 'gallery', 1, 'photo'] },
            { ...file, field: 'files', path: [1] },
          ],
        },
        LABELS,
        wording,
      ),
    ).toEqual(['gallery.2.photo: Wrong type.', 'content.0.props.gallery.1.photo: Wrong type.', 'Files: Wrong type.'])
  })

  it('names a reference to nothing by the label of its field and says that the entry is gone', () => {
    expect(restoreProblems({ refs: [{ field: 'shareImage', to: 'media', id: 'm1' }] }, LABELS, plain)).toEqual([
      'Teilen-Bild: gone from media',
    ])
  })

  it('places a position by what the refusing step checks', () => {
    const details = { problems: [{ path: '/1/href', message: 'must be string' }] }

    expect(restoreProblems(details, LABELS, { ...plain, position: (segments) => `at ${segments.join('.')}` })).toEqual([
      'at 1.href: must be string',
    ])
  })

  it('names a problem of a field that its own schema checks by the label of that field', () => {
    const details = {
      problems: [
        { path: '/', message: 'is required' },
        { path: '/url', message: 'must be string' },
        { path: '/0', message: 'twice' },
      ],
    }

    expect(restoreProblems(details, LABELS, { ...plain, checked: 'title' })).toEqual([
      'Titel: is required',
      'Titel: must be string',
      'Blocks: twice',
    ])
  })

  it('gives a problem of the whole entry without a place in front', () => {
    expect(restoreProblems({ problems: [{ path: '', message: 'body must be an array' }] }, LABELS, plain)).toEqual([
      'body must be an array',
    ])
  })

  it('has nothing to say without details', () => {
    expect(restoreProblems(undefined, LABELS, plain)).toEqual([])
  })
})

describe('restoreConsequences', () => {
  const FIELD_KEYS = ['title', 'slug', 'status', 'parent', 'shareImage', 'layout', 'content']
  const saved = {
    title: 'Team',
    slug: 'team',
    status: 'published',
    parent: '',
    shareImage: '',
    layout: 'wide',
    content: [],
  }
  const baseline = (over: Partial<RestoreBaseline> = {}): RestoreBaseline => ({
    savedValues: saved,
    fieldKeys: FIELD_KEYS,
    emptyValues: {},
    blocksField: 'content',
    workflow: { field: 'status', live: 'published' },
    startPage: { field: 'slug', slug: 'home' },
    sharedFields: ['shareImage', 'parent', 'layout'],
    redirects: false,
    delivery: false,
    ...over,
  })
  const version = (over: Record<string, unknown> = {}) => ({ ...saved, ...over })
  const draftSaved = { ...saved, status: 'draft' }
  const status = (change: 'offline' | 'live' | 'republish', over: { allLocales?: boolean; files?: boolean } = {}) => ({
    kind: 'status',
    change,
    allLocales: false,
    files: false,
    ...over,
  })

  it('says that a draft over a live language takes it offline', () => {
    expect(restoreConsequences(version({ status: 'draft' }), baseline())).toEqual([status('offline')])
  })

  it('names the removal of the delivered files only for a collection that is delivered', () => {
    expect(restoreConsequences(version({ status: 'draft' }), baseline({ delivery: true }))).toEqual([
      status('offline', { files: true }),
    ])
    expect(restoreConsequences(version({ title: 'Old title' }), baseline({ delivery: true }))).toEqual([
      status('republish'),
    ])
  })

  it('says that every language is affected when the status field is not localized', () => {
    expect(restoreConsequences(version({ status: 'draft' }), baseline({ sharedFields: ['status'] }))).toEqual([
      status('offline', { allLocales: true }),
    ])
    expect(
      restoreConsequences(
        version({ title: 'Old title' }),
        baseline({ sharedFields: ['status'], savedValues: draftSaved }),
      ),
    ).toEqual([status('live', { allLocales: true })])
  })

  it('says that a live version over a draft publishes the old content at once', () => {
    expect(restoreConsequences(version({ status: 'published' }), baseline({ savedValues: draftSaved }))).toEqual([
      status('live'),
    ])
  })

  it('says that a live version over a live language publishes it again', () => {
    expect(restoreConsequences(version({ title: 'Old title' }), baseline())).toEqual([status('republish')])
  })

  it('has nothing to say when neither the record nor the version is live', () => {
    expect(
      restoreConsequences(version({ status: 'draft', title: 'Old title' }), baseline({ savedValues: draftSaved })),
    ).toEqual([])
  })

  it('treats a version without the status field as keeping the saved status', () => {
    const { status: _status, ...withoutStatus } = saved
    expect(restoreConsequences(withoutStatus, baseline())).toEqual([status('republish')])
  })

  it('names no status for a collection without a workflow', () => {
    expect(restoreConsequences(version({ title: 'Old title' }), baseline({ workflow: undefined }))).toEqual([])
  })

  it('reports a new address from the saved to the restored one', () => {
    expect(restoreConsequences(version({ slug: 'old-team' }), baseline())).toContainEqual({
      kind: 'address',
      from: '/team',
      to: '/old-team',
      allLocales: false,
      redirect: false,
    })
  })

  it('promises a redirect when the address changes of a page that is live before and after, and the feature is on', () => {
    expect(restoreConsequences(version({ slug: 'old-team' }), baseline({ redirects: true }))).toContainEqual({
      kind: 'address',
      from: '/team',
      to: '/old-team',
      allLocales: false,
      redirect: true,
    })
  })

  it('promises no redirect when the restore takes the page offline or the page is a draft', () => {
    const offline = restoreConsequences(version({ slug: 'old-team', status: 'draft' }), baseline({ redirects: true }))
    expect(offline).toContainEqual(expect.objectContaining({ kind: 'address', redirect: false }))
    const draft = restoreConsequences(
      version({ slug: 'old-team', status: 'draft' }),
      baseline({ redirects: true, savedValues: draftSaved }),
    )
    expect(draft).toEqual([expect.objectContaining({ kind: 'address', redirect: false })])
    const goesLive = restoreConsequences(
      version({ slug: 'old-team' }),
      baseline({ redirects: true, savedValues: draftSaved }),
    )
    expect(goesLive).toContainEqual(expect.objectContaining({ kind: 'address', redirect: false }))
  })

  it('reports a moved parent and does not list it again as a field of every language', () => {
    const consequences = restoreConsequences(version({ parent: 'p9' }), baseline({ redirects: true }))
    expect(consequences).toContainEqual({ kind: 'parent', redirect: true, allLocales: true })
    expect(consequences.some((entry) => entry.kind === 'shared')).toBe(false)
  })

  it('says a moved parent or a new address reaches every language when the field is not localized', () => {
    const consequences = restoreConsequences(version({ slug: 'old-team' }), baseline({ sharedFields: ['slug'] }))
    expect(consequences).toContainEqual(expect.objectContaining({ kind: 'address', allLocales: true }))
    expect(consequences.some((entry) => entry.kind === 'shared')).toBe(false)
  })

  it('lists the changed fields that apply to every language, not the localized ones', () => {
    const consequences = restoreConsequences(
      version({ layout: 'narrow', shareImage: 'm1', title: 'Old title' }),
      baseline(),
    )
    expect(consequences).toContainEqual({ kind: 'shared', fields: ['shareImage', 'layout'] })
  })

  it('compares with the saved record: the home page version carries the home slug, the saved form holds a blank', () => {
    const home = { ...saved, slug: '' }
    expect(
      restoreConsequences(version({ slug: 'home' }), baseline({ savedValues: home })).some(
        (entry) => entry.kind === 'address',
      ),
    ).toBe(false)
  })

  it('names no field and no address that the version does not have, because a restore keeps their values', () => {
    const { layout: _layout, slug: _slug, parent: _parent, ...older } = version({})
    expect(restoreConsequences(older, baseline())).toEqual([status('republish')])
  })

  it('reads null in the version and an empty value in the saved record as the same', () => {
    expect(restoreConsequences(version({ shareImage: null, parent: null }), baseline())).toEqual([status('republish')])
  })

  it('reads an empty field as unchanged although the editor holds an object for it', () => {
    const period = { from: null, to: null }
    const withPeriod = baseline({
      fieldKeys: [...FIELD_KEYS, 'period'],
      emptyValues: { period },
      sharedFields: ['period'],
      savedValues: { ...saved, period },
    })
    expect(restoreConsequences(version({ period: null }), withPeriod)).toEqual([status('republish')])
    expect(restoreConsequences(version({ period: { from: 1, to: 2 } }), withPeriod)).toContainEqual({
      kind: 'shared',
      fields: ['period'],
    })
  })

  it('names the block aliases among the fields of every language only when those of another language change', () => {
    const blocks = [{ id: 'a', type: 'text' }]
    const withAliases = baseline({
      fieldKeys: [...FIELD_KEYS, 'blockAliases'],
      sharedFields: ['blockAliases'],
      savedValues: { ...saved, content: blocks, blockAliases: { de: { a: 'Intro' }, en: { a: 'Lead' } } },
    })
    const shared = (blockAliases: unknown) =>
      restoreConsequences(version({ content: blocks, blockAliases }), withAliases, 'de').filter(
        (entry) => entry.kind === 'shared',
      )
    expect(shared({ de: { a: 'Start' }, en: { a: 'Lead' } })).toEqual([])
    expect(shared({ de: { a: 'Intro' }, en: { a: 'Opening' } })).toEqual([{ kind: 'shared', fields: ['blockAliases'] }])
  })

  it('has no consequences for a version without a stored snapshot', () => {
    expect(restoreConsequences(null, baseline())).toEqual([])
  })
})

describe('restoreConsequences for hidden blocks', () => {
  const block = (id: string, hidden = false) => ({
    id,
    type: 'text',
    props: { body: id },
    ...(hidden ? { hidden: true } : {}),
  })
  const saved = { title: 'Team', content: [block('A'), block('B', true), block('C')] }
  const baseline: RestoreBaseline = {
    savedValues: saved,
    fieldKeys: ['title', 'content'],
    emptyValues: {},
    blocksField: 'content',
    workflow: undefined,
    startPage: { field: 'slug', slug: 'home' },
    sharedFields: [],
    redirects: false,
    delivery: false,
  }

  it('names the blocks the restore shows again and those it hides', () => {
    const consequences = restoreConsequences(
      { ...saved, content: [block('A', true), block('B'), block('C')] },
      baseline,
    )
    expect(consequences).toEqual([
      { kind: 'shown', blocks: [block('B')] },
      { kind: 'hidden', blocks: [block('A', true)] },
    ])
  })

  it('names no block when the visibility stays as saved', () => {
    expect(restoreConsequences({ ...saved, title: 'Old' }, baseline)).toEqual([])
  })

  it('looks at no blocks in a collection without a block field', () => {
    expect(restoreConsequences({ ...saved, content: [block('A', true)] }, { ...baseline, blocksField: '' })).toEqual([])
  })
})
