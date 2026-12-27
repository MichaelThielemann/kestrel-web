import { describe, expect, it } from 'vitest'
import { withFieldGrantsKept } from './kept-fields'

const gate = ['authn.requireUser', 'authz.requireRole', 'authz.require:pages.write']

describe('withFieldGrantsKept', () => {
  it('keeps the fields right behind the permission check and cuts the answer last', () => {
    expect(
      withFieldGrantsKept([
        ...gate,
        'validate.check:pages.body',
        { atomic: ['content.update:pages?expectedUpdatedAt=required', 'events.emit:page.updated'] },
        'events.relay',
      ]),
    ).toEqual([
      ...gate,
      'authz.keepFields:pages',
      'validate.check:pages.body',
      { atomic: ['content.update:pages?expectedUpdatedAt=required', 'events.emit:page.updated'] },
      'events.relay',
      'authz.fields:pages?shape=item',
    ])
  })

  it('stays in front of the first step that handles the entry when a project checks another permission behind it', () => {
    expect(
      withFieldGrantsKept([...gate, 'content.update:pages', 'authz.require:project.notify', 'project.notify']),
    ).toEqual([
      ...gate,
      'authz.keepFields:pages',
      'content.update:pages',
      'authz.require:project.notify',
      'project.notify',
      'authz.fields:pages?shape=item',
    ])
    expect(
      withFieldGrantsKept([
        'authn.requireUser',
        'authz.require:pages.write',
        'authz.require:pages.publish',
        'workflow.schedule:pages?transition=publish',
      ]),
    ).toEqual([
      'authn.requireUser',
      'authz.require:pages.write',
      'authz.require:pages.publish',
      'authz.keepFields:pages',
      'workflow.schedule:pages?transition=publish',
    ])
  })

  it('names media items and accounts by their own word, and a list by its shape', () => {
    expect(withFieldGrantsKept([...gate, 'media.upload'])).toEqual([
      ...gate,
      'authz.keepFields:media',
      'media.upload',
      'authz.fields:media?shape=item',
    ])
    expect(withFieldGrantsKept([...gate, 'authn.listUsers'])).toEqual([
      ...gate,
      'authn.listUsers',
      'authz.fields:users?shape=array',
    ])
    expect(withFieldGrantsKept([...gate, 'revisions.listCopies:pages'])).toEqual([
      ...gate,
      'revisions.listCopies:pages',
      'authz.fields:pages?shape=list',
    ])
  })

  it('adds no step a pipeline already runs', () => {
    const written = [
      ...gate,
      'authz.keepFields:media',
      'images.setFraming',
      'media.get',
      'authz.fields:media?shape=item',
    ]
    expect(withFieldGrantsKept(written)).toEqual(written)
  })

  it('leaves alone what only events and schedules start, and what answers no entry', () => {
    for (const steps of [
      ['workflow.applyScheduled:pages', 'events.emit:page.updated'],
      ['content.update:pages'],
      [...gate, 'content.remove:pages', 'events.relay'],
      [...gate, 'content.get:pages', 'delivery.readStatus:pages'],
      [],
    ]) {
      expect(withFieldGrantsKept(steps)).toEqual(steps)
    }
  })
})
