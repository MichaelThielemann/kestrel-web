import { describe, expect, it } from 'vitest'
import { fieldNames, hasRestoreGap, restoreConsequences, restoreProblems, type RestoreBaseline } from './revision-restore'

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

describe('restoreProblems', () => {
  it('turns the validator details into lines that name the field by its label', () => {
    const details = {
      fields: [{ field: 'title', message: 'required' }],
      problems: [{ path: '/body/2', message: 'unknown block type' }],
      refs: [{ field: 'shareImage', to: 'media', id: 'm1' }],
    }
    expect(restoreProblems(details, LABELS)).toEqual([
      'Titel: required',
      '/body/2: unknown block type',
      'Teilen-Bild: media/m1',
    ])
  })

  it('drops the path prefix when the problem has none', () => {
    expect(restoreProblems({ problems: [{ path: '', message: 'body must be an array' }] }, LABELS)).toEqual(['body must be an array'])
  })

  it('has nothing to say without details', () => {
    expect(restoreProblems(undefined, LABELS)).toEqual([])
  })
})

describe('restoreConsequences', () => {
  const FIELD_KEYS = ['title', 'slug', 'status', 'parent', 'shareImage', 'layout', 'content']
  const saved = { title: 'Team', slug: 'team', status: 'published', parent: '', shareImage: '', layout: 'wide', content: [] }
  const baseline = (over: Partial<RestoreBaseline> = {}): RestoreBaseline => ({
    savedValues: saved,
    fieldKeys: FIELD_KEYS,
    emptyValues: {},
    blocksField: 'content',
    workflow: { field: 'status', live: 'published' },
    homeSlug: 'home',
    sharedFields: ['shareImage', 'parent', 'layout'],
    redirects: false,
    ...over,
  })
  const version = (over: Record<string, unknown> = {}) => ({ ...saved, ...over })

  it('says that a draft over a live language takes it offline', () => {
    expect(restoreConsequences(version({ status: 'draft' }), baseline())).toEqual([{ kind: 'status', change: 'offline' }])
  })

  it('says that a live version over a draft publishes the old content at once', () => {
    const draft = { ...saved, status: 'draft' }
    expect(restoreConsequences(version({ status: 'published' }), baseline({ savedValues: draft }))).toEqual([{ kind: 'status', change: 'live' }])
  })

  it('says that a live version over a live language publishes it again', () => {
    expect(restoreConsequences(version({ title: 'Old title' }), baseline())).toEqual([{ kind: 'status', change: 'republish' }])
  })

  it('has nothing to say when neither the record nor the version is live', () => {
    const draft = { ...saved, status: 'draft' }
    expect(restoreConsequences(version({ status: 'draft', title: 'Old title' }), baseline({ savedValues: draft }))).toEqual([])
  })

  it('treats a version without the status field as keeping the saved status', () => {
    const { status: _status, ...withoutStatus } = saved
    expect(restoreConsequences(withoutStatus, baseline())).toEqual([{ kind: 'status', change: 'republish' }])
  })

  it('names no status for a collection without a workflow', () => {
    expect(restoreConsequences(version({ title: 'Old title' }), baseline({ workflow: undefined }))).toEqual([])
  })

  it('reports a new address, with the redirect only when the feature is on', () => {
    const snapshot = version({ slug: 'old-team' })
    expect(restoreConsequences(snapshot, baseline())).toContainEqual({ kind: 'address', redirect: false, allLocales: false })
    expect(restoreConsequences(snapshot, baseline({ redirects: true }))).toContainEqual({ kind: 'address', redirect: true, allLocales: false })
  })

  it('reports a moved parent and does not list it again as a field of every language', () => {
    const consequences = restoreConsequences(version({ parent: 'p9' }), baseline({ redirects: true }))
    expect(consequences).toContainEqual({ kind: 'parent', redirect: true, allLocales: true })
    expect(consequences.some((entry) => entry.kind === 'shared')).toBe(false)
  })

  it('says a moved parent or a new address reaches every language when the field is not localized', () => {
    const consequences = restoreConsequences(version({ slug: 'old-team' }), baseline({ sharedFields: ['slug'] }))
    expect(consequences).toContainEqual({ kind: 'address', redirect: false, allLocales: true })
    expect(consequences.some((entry) => entry.kind === 'shared')).toBe(false)
  })

  it('lists the changed fields that apply to every language, not the localized ones', () => {
    const consequences = restoreConsequences(version({ layout: 'narrow', shareImage: 'm1', title: 'Old title' }), baseline())
    expect(consequences).toContainEqual({ kind: 'shared', fields: ['shareImage', 'layout'] })
  })

  it('compares with the saved record: the home page version carries the home slug, the saved form holds a blank', () => {
    const home = { ...saved, slug: '' }
    expect(restoreConsequences(version({ slug: 'home' }), baseline({ savedValues: home })).some((entry) => entry.kind === 'address')).toBe(false)
  })

  it('reads null in the version and an empty value in the saved record as the same', () => {
    const consequences = restoreConsequences(version({ shareImage: null, parent: null }), baseline())
    expect(consequences).toEqual([{ kind: 'status', change: 'republish' }])
  })

  it('reads a field the record never had as unchanged although the editor shows a placeholder value for it', () => {
    const withAccent = baseline({ fieldKeys: [...FIELD_KEYS, 'accent'], emptyValues: { accent: '#2266cc' }, sharedFields: ['accent'], savedValues: { ...saved, accent: '#2266cc' } })
    expect(restoreConsequences(version({ accent: null }), withAccent)).toEqual([{ kind: 'status', change: 'republish' }])
    expect(restoreConsequences(version({ accent: '#aa0000' }), withAccent)).toContainEqual({ kind: 'shared', fields: ['accent'] })
  })

  it('has no consequences for a version without a stored snapshot', () => {
    expect(restoreConsequences(null, baseline())).toEqual([])
  })
})
