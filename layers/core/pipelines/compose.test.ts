import { describe, expect, it } from 'vitest'
import type { PresetStep } from '../module-registry'
import {
  appendRelay,
  applyExclude,
  applyFeaturePatches,
  applyOverrides,
  applySchedules,
  entriesWithout,
  foldTrailingEmit,
  groupSignatureOf,
  mergePipelines,
  placeIndexStepsLast,
} from './compose'
import type { Patch } from './compose'

type F = 'a' | 'b'

describe('applyFeaturePatches', () => {
  it('inserts steps before an anchor', () => {
    const pipelines = { p: ['one', 'two', 'three'] }
    const patches: readonly Patch<F>[] = [{ pipeline: 'p', steps: ['inserted'], at: 'before', anchor: 'two' }]
    const result = applyFeaturePatches(pipelines, 'a', patches, new Set<F>(['a']))
    expect(result.p).toEqual(['one', 'inserted', 'two', 'three'])
  })

  it('inserts steps after an anchor', () => {
    const pipelines = { p: ['one', 'two', 'three'] }
    const patches: readonly Patch<F>[] = [{ pipeline: 'p', steps: ['inserted'], at: 'after', anchor: 'two' }]
    const result = applyFeaturePatches(pipelines, 'a', patches, new Set<F>(['a']))
    expect(result.p).toEqual(['one', 'two', 'inserted', 'three'])
  })

  it('keeps an after-patch next to its anchor when a later before-patch targets the step behind it', () => {
    const pipelines = { p: ['save', 'emit'] }
    const patches: readonly Patch<F>[] = [
      { pipeline: 'p', steps: ['record'], at: 'after', anchor: 'save' },
      { pipeline: 'p', steps: ['index'], at: 'before', anchor: 'emit' },
    ]
    const result = applyFeaturePatches(pipelines, 'a', patches, new Set<F>(['a']))
    expect(result.p).toEqual(['save', 'record', 'index', 'emit'])
  })

  it('inserts steps at the start', () => {
    const pipelines = { p: ['one', 'two'] }
    const patches: readonly Patch<F>[] = [{ pipeline: 'p', steps: ['zero'], at: 'start' }]
    const result = applyFeaturePatches(pipelines, 'a', patches, new Set<F>(['a']))
    expect(result.p).toEqual(['zero', 'one', 'two'])
  })

  it('inserts steps at the end', () => {
    const pipelines = { p: ['one', 'two'] }
    const patches: readonly Patch<F>[] = [{ pipeline: 'p', steps: ['three'], at: 'end' }]
    const result = applyFeaturePatches(pipelines, 'a', patches, new Set<F>(['a']))
    expect(result.p).toEqual(['one', 'two', 'three'])
  })

  it('applies two before-patches against the same anchor so the later one lands after the earlier one', () => {
    const pipelines = { p: ['one', 'anchor', 'three'] }
    const patches: readonly Patch<F>[] = [
      { pipeline: 'p', steps: ['first'], at: 'before', anchor: 'anchor' },
      { pipeline: 'p', steps: ['second'], at: 'before', anchor: 'anchor' },
    ]
    const result = applyFeaturePatches(pipelines, 'a', patches, new Set<F>(['a']))
    expect(result.p).toEqual(['one', 'first', 'second', 'anchor', 'three'])
  })

  it('throws naming feature, pipeline and anchor when the anchor is missing', () => {
    const pipelines = { p: ['one', 'two'] }
    const patches: readonly Patch<F>[] = [{ pipeline: 'p', steps: ['x'], at: 'before', anchor: 'missing' }]
    expect(() => applyFeaturePatches(pipelines, 'a', patches, new Set<F>(['a']))).toThrow(/"a".*"p".*"missing"/s)
  })

  it('throws naming feature, pipeline and anchor when the anchor occurs more than once', () => {
    const pipelines = { p: ['dup', 'dup'] }
    const patches: readonly Patch<F>[] = [{ pipeline: 'p', steps: ['x'], at: 'before', anchor: 'dup' }]
    expect(() => applyFeaturePatches(pipelines, 'a', patches, new Set<F>(['a']))).toThrow(/"a".*"p".*"dup"/s)
  })

  it('throws when a step being inserted already exists in the pipeline', () => {
    const pipelines = { p: ['one', 'two'] }
    const patches: readonly Patch<F>[] = [{ pipeline: 'p', steps: ['one'], at: 'end' }]
    expect(() => applyFeaturePatches(pipelines, 'a', patches, new Set<F>(['a']))).toThrow()
  })

  it('skips a patch whose when-feature is not enabled', () => {
    const pipelines = { p: ['one'] }
    const patches: readonly Patch<F>[] = [{ pipeline: 'p', steps: ['two'], when: 'b', at: 'end' }]
    const result = applyFeaturePatches(pipelines, 'a', patches, new Set<F>(['a']))
    expect(result.p).toEqual(['one'])
  })

  it('applies a patch whose when-feature is enabled', () => {
    const pipelines = { p: ['one'] }
    const patches: readonly Patch<F>[] = [{ pipeline: 'p', steps: ['two'], when: 'b', at: 'end' }]
    const result = applyFeaturePatches(pipelines, 'a', patches, new Set<F>(['a', 'b']))
    expect(result.p).toEqual(['one', 'two'])
  })

  it('does not mutate the input pipelines', () => {
    const pipelines = { p: ['one'] }
    const patches: readonly Patch<F>[] = [{ pipeline: 'p', steps: ['two'], at: 'end' }]
    applyFeaturePatches(pipelines, 'a', patches, new Set<F>(['a']))
    expect(pipelines.p).toEqual(['one'])
  })
})

describe('mergePipelines', () => {
  it('adds whole pipelines from a feature', () => {
    const base = { p: ['one'] }
    const result = mergePipelines(base, { q: ['two'] }, 'a')
    expect(result).toEqual({ p: ['one'], q: ['two'] })
  })

  it('throws when a feature pipeline name collides with an existing one', () => {
    const base = { p: ['one'] }
    expect(() => mergePipelines(base, { p: ['two'] }, 'a')).toThrow()
  })
})

describe('applyOverrides', () => {
  it('replaces the composed step list of a pipeline', () => {
    const pipelines = { p: ['one', 'two'] }
    const result = applyOverrides(pipelines, { p: ['only'] })
    expect(result.p).toEqual(['only'])
  })

  it('throws for an unknown pipeline name', () => {
    const pipelines = { p: ['one'] }
    expect(() => applyOverrides(pipelines, { missing: ['x'] })).toThrow()
  })
})

describe('applyExclude', () => {
  it('removes a pipeline and every trigger pointing at it', () => {
    const pipelines = { p: ['one'], q: ['two'] }
    const triggers = [{ pipeline: 'p' }, { pipeline: 'q' }]
    const result = applyExclude(pipelines, triggers, ['p'])
    expect(result.pipelines).toEqual({ q: ['two'] })
    expect(result.triggers).toEqual([{ pipeline: 'q' }])
  })

  it('throws for an unknown pipeline name', () => {
    const pipelines = { p: ['one'] }
    expect(() => applyExclude(pipelines, [], ['missing'])).toThrow()
  })
})

describe('applySchedules', () => {
  it('replaces the cron expression of a matching cron trigger', () => {
    const triggers = [
      { cron: '0 * * * *', pipeline: 'p' },
      { http: 'GET /x', pipeline: 'q' },
    ] as const
    const result = applySchedules(triggers, { p: '5 * * * *' })
    expect(result).toEqual([
      { cron: '5 * * * *', pipeline: 'p' },
      { http: 'GET /x', pipeline: 'q' },
    ])
  })

  it('throws for an unknown or non-cron pipeline name', () => {
    const triggers = [{ http: 'GET /x', pipeline: 'q' }] as const
    expect(() => applySchedules(triggers, { q: '5 * * * *' })).toThrow()
    expect(() => applySchedules(triggers, { missing: '5 * * * *' })).toThrow()
  })
})

describe('entriesWithout', () => {
  const update = [
    'authn.requireUser',
    'authz.require:pages.write',
    'project.log',
    { atomic: ['content.update:pages'] },
    'events.emit:page.updated',
  ]

  it('drops the named steps wherever they stand and keeps the group and every other step', () => {
    expect(
      entriesWithout('updatePage', update, [
        'authn.requireUser',
        'authz.require:pages.write',
        'events.emit:page.updated',
      ]),
    ).toEqual(['project.log', { atomic: ['content.update:pages'] }])
    expect(
      entriesWithout(
        'updatePage',
        ['project.first', ...update],
        ['authn.requireUser', 'authz.require:pages.write', 'events.emit:page.updated'],
      ),
    ).toEqual(['project.first', 'project.log', { atomic: ['content.update:pages'] }])
  })

  it('throws and names a step that is missing or stands in the group', () => {
    expect(() => entriesWithout('updatePage', update, ['authz.require:pages.publish'])).toThrow(
      'pipeline "updatePage" was expected to run "authz.require:pages.publish" outside its atomic group',
    )
    expect(() => entriesWithout('updatePage', update, ['content.update:pages'])).toThrow('"content.update:pages"')
  })
})

describe('foldTrailingEmit', () => {
  it("moves a bare trailing emit into the pipeline's sole atomic group", () => {
    const entries = [{ atomic: ['content.create:pages'] }, 'events.emit:page.created']
    expect(foldTrailingEmit('createPage', entries)).toEqual([
      { atomic: ['content.create:pages', 'events.emit:page.created'] },
    ])
  })

  it('moves only the emit, leaving every step between the group and the emit in place', () => {
    const entries = [
      { atomic: ['content.update:pages'] },
      'delivery.publish:pages',
      'delivery.exportLlms',
      'revisions.reportRestore',
      'events.emit:page.restored',
    ]
    expect(foldTrailingEmit('restorePageRevision', entries)).toEqual([
      { atomic: ['content.update:pages', 'events.emit:page.restored'] },
      'delivery.publish:pages',
      'delivery.exportLlms',
      'revisions.reportRestore',
    ])
  })

  it('leaves a pipeline with no group unchanged', () => {
    const entries = ['authn.requireUser', 'events.emit:auth.loggedIn']
    expect(foldTrailingEmit('login', entries)).toEqual(entries)
  })

  it('leaves a pipeline whose last entry is not an emit unchanged', () => {
    const entries = [{ atomic: ['content.create:pages'] }, 'delivery.publish:pages']
    expect(foldTrailingEmit('createPage', entries)).toEqual(entries)
  })

  it('places the emit before a trailing path index step, which must stay last in the group', () => {
    const entries = [
      { atomic: ['content.create:pages', 'site.indexPath:pages'] },
      'site.announcePaths',
      'events.emit:page.created',
    ]
    expect(foldTrailingEmit('createPage', entries)).toEqual([
      { atomic: ['content.create:pages', 'events.emit:page.created', 'site.indexPath:pages'] },
      'site.announcePaths',
    ])
  })

  it('throws naming the pipeline when it has more than one atomic group', () => {
    const entries = [{ atomic: ['a'] }, { atomic: ['b'] }, 'events.emit:x']
    expect(() => foldTrailingEmit('twoGroups', entries)).toThrow(/"twoGroups"/)
  })
})

describe('appendRelay', () => {
  it('appends after a bare trailing emit', () => {
    const entries = ['authn.requireUser', 'events.emit:auth.loggedIn']
    expect(appendRelay(entries)).toEqual(['authn.requireUser', 'events.emit:auth.loggedIn', 'events.relay'])
  })

  it('appends after an emit folded into the trailing atomic group', () => {
    const entries = [{ atomic: ['content.create:pages', 'events.emit:page.created'] }]
    expect(appendRelay(entries)).toEqual([
      { atomic: ['content.create:pages', 'events.emit:page.created'] },
      'events.relay',
    ])
  })

  it('leaves a pipeline whose last step is not an emit unchanged', () => {
    const entries = ['authn.requireUser', 'authz.require:pages.read']
    expect(appendRelay(entries)).toEqual(entries)
  })

  it('leaves a pipeline whose group does not end in an emit unchanged', () => {
    const entries = [{ atomic: ['content.create:pages'] }, 'delivery.publish:pages']
    expect(appendRelay(entries)).toEqual(entries)
  })

  it('appends to an empty pipeline unchanged', () => {
    expect(appendRelay([])).toEqual([])
  })

  it('inserts right after the emit, keeping a later step that reads the result outside the group', () => {
    const entries = [{ atomic: ['content.update:pages', 'events.emit:page.restored'] }, 'revisions.reportRestore']
    expect(appendRelay(entries)).toEqual([
      { atomic: ['content.update:pages', 'events.emit:page.restored'] },
      'events.relay',
      'revisions.reportRestore',
    ])
  })
})

describe('appendRelay after a path announcement', () => {
  it('inserts after the announcement that must directly follow the group', () => {
    const entries = [
      { atomic: ['content.create:pages', 'events.emit:page.created', 'site.indexPath:pages'] },
      'site.announcePaths',
    ]
    expect(appendRelay(entries)).toEqual([...entries, 'events.relay'])
  })
})

describe('placeIndexStepsLast', () => {
  it('moves a path index step to the end of its atomic group', () => {
    const entries = [
      'authn.requireUser',
      { atomic: ['content.create:pages', 'site.indexPath:pages', 'references.index:pages'] },
      'site.announcePaths',
    ]
    expect(placeIndexStepsLast(entries)).toEqual([
      'authn.requireUser',
      { atomic: ['content.create:pages', 'references.index:pages', 'site.indexPath:pages'] },
      'site.announcePaths',
    ])
  })

  it('moves the mount index step the same way', () => {
    expect(placeIndexStepsLast([{ atomic: ['site.indexMounts', 'content.set:settings'] }])).toEqual([
      { atomic: ['content.set:settings', 'site.indexMounts'] },
    ])
  })

  it('leaves a pipeline without an index step unchanged', () => {
    const entries = [{ atomic: ['content.create:news'] }, 'events.emit:news.created']
    expect(placeIndexStepsLast(entries)).toEqual(entries)
  })
})

describe('groupSignatureOf', () => {
  it('finds a content write and reports its collection', () => {
    expect(
      groupSignatureOf({ atomic: ['references.check:pages', 'content.create:pages', 'references.index:pages'] }),
    ).toEqual({
      step: 'content.create:pages',
      target: 'pages',
    })
  })

  it('recognizes content.set as a content write, matching the same target as content.create', () => {
    const signature = groupSignatureOf({ atomic: ['content.set:pages'] })
    expect(signature?.target).toBe('pages')
  })

  it('finds authn.deleteUser with no target', () => {
    expect(groupSignatureOf({ atomic: ['authn.deleteUser', 'events.emit:user.deleted?with=result'] })).toEqual({
      step: 'authn.deleteUser',
      target: undefined,
    })
  })

  it.each(['authn.updateUser', 'authn.deactivateUser'])('finds %s with no target', (step) => {
    expect(groupSignatureOf({ atomic: [step] })).toEqual({ step, target: undefined })
  })

  it('returns undefined for a group with neither', () => {
    expect(groupSignatureOf({ atomic: ['references.check:pages'] })).toBeUndefined()
  })
})

describe('Patch typed against the step catalogue', () => {
  it('accepts registered step names', () => {
    const patch: Patch<F, PresetStep> = {
      pipeline: 'uploadMedia',
      steps: ['sanitize.svg'],
      at: 'before',
      anchor: 'media.upload',
    }
    const result = applyFeaturePatches({ uploadMedia: ['media.upload'] }, 'a', [patch], new Set<F>(['a']))
    expect(result.uploadMedia).toEqual(['sanitize.svg', 'media.upload'])
  })

  it('rejects a misspelled step name', () => {
    // @ts-expect-error "authn.requireUsr" is not a registered step
    const patch: Patch<F, PresetStep> = { pipeline: 'logout', steps: ['authn.requireUsr'], at: 'start' }
    expect(patch.steps).toEqual(['authn.requireUsr'])
  })

  it('rejects a misspelled anchor', () => {
    const patch: Patch<F, PresetStep> = {
      pipeline: 'uploadMedia',
      steps: ['sanitize.svg'],
      at: 'before',
      // @ts-expect-error "media.uplod" is not a registered step
      anchor: 'media.uplod',
    }
    expect(patch.at).toBe('before')
  })
})
