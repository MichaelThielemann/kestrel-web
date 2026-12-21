import { describe, expect, it } from 'vitest'
import type { AdminTransition } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import { bulkTransition, layoutTransitions, stateLabel, transitionLabel, transitionViews } from './workflow-transitions'

const t = (key: string, params?: Record<string, unknown>): string => {
  const text = (en as Record<string, string>)[key] ?? key
  return text.replace(/\{(\w+)\}/g, (_m, name: string) => String(params?.[name] ?? ''))
}

const run: AdminTransition['run'] = { method: 'POST', path: '/x' }
const transition = (name: string, from: string[], to: string, extra: Partial<AdminTransition> = {}): AdminTransition => ({ name, from, to, comment: 'none', run, ...extra })
const workflow = { field: 'status', live: 'published', draft: 'draft' }

const collection = {
  workflow,
  transitions: [
    transition('submit', ['draft'], 'review'),
    transition('approve', ['review'], 'published', { comment: 'optional' }),
    transition('reject', ['review'], 'draft', { comment: 'required' }),
    transition('unpublish', ['published'], 'draft'),
  ],
}

describe('transitionLabel', () => {
  it('prefers the label of the project, in the admin language', () => {
    const labelled = { workflowLabels: { transitions: { approve: { de: 'Freigeben', en: 'Release' } } } }
    expect(transitionLabel(labelled, 'approve', t, 'en')).toBe('Release')
    expect(transitionLabel(labelled, 'approve', t, 'de')).toBe('Freigeben')
  })

  it('falls back to the text of a template transition, then to the name', () => {
    expect(transitionLabel({}, 'publish', t, 'en')).toBe('Publish')
    expect(transitionLabel({}, 'check', t, 'en')).toBe('check')
  })
})

describe('stateLabel', () => {
  it('names the review state and returns an unknown state as it is', () => {
    expect(stateLabel({}, 'review', t, 'en')).toBe('In review')
    expect(stateLabel({}, 'legal', t, 'en')).toBe('legal')
  })
})

describe('transitionViews', () => {
  it('lists only the transitions that start in the saved state', () => {
    const views = transitionViews(collection, 'review', null, t, 'en')
    expect(views.map((view) => view.transition.name)).toEqual(['approve', 'reject'])
  })

  it('lists none while the state is unknown', () => {
    expect(transitionViews(collection, undefined, null, t, 'en')).toEqual([])
  })

  it('leaves out a transition the caller may not run', () => {
    const open = { ...collection, transitions: [transition('submit', ['draft'], 'review', { run: undefined })] }
    expect(transitionViews(open, 'draft', null, t, 'en')).toEqual([])
  })

  it('marks a transition the status read blocked, with the reason in words', () => {
    const views = transitionViews(collection, 'review', [
      { transition: 'approve', to: 'published', blocked: { code: 'sameActor' } },
      { transition: 'reject', to: 'draft', blocked: null },
    ], t, 'en')
    expect(views[0]).toMatchObject({ available: false, reason: 'Another person has to do this step.' })
    expect(views[1]).toMatchObject({ available: true, reason: '' })
  })

  it('names the language whose required fields are empty', () => {
    const views = transitionViews(collection, 'review', [{ transition: 'approve', to: 'published', blocked: { code: 'incomplete', details: { locale: 'de' } } }], t, 'en')
    expect(views[0]?.reason).toBe('Required fields in DE are still empty.')
  })

  it('treats a transition the status read does not list as not possible from the state', () => {
    const views = transitionViews(collection, 'review', [], t, 'en')
    expect(views.every((view) => !view.available)).toBe(true)
  })
})

describe('layoutTransitions', () => {
  it('puts the step that makes the entry live first and the rest in the menu', () => {
    const views = transitionViews(collection, 'review', null, t, 'en')
    const layout = layoutTransitions(views, 'published')
    expect(layout.main?.transition.name).toBe('approve')
    expect(layout.more.map((view) => view.transition.name)).toEqual(['reject'])
  })

  it('takes the first step when none makes the entry live', () => {
    const layout = layoutTransitions(transitionViews(collection, 'draft', null, t, 'en'), 'published')
    expect(layout.main?.transition.name).toBe('submit')
  })
})

describe('bulkTransition', () => {
  it('finds the step into the live state and the step back to draft that need no comment', () => {
    const simple = { workflow, transitions: [transition('publish', ['draft'], 'published'), transition('unpublish', ['published'], 'draft')] }
    expect(bulkTransition(simple, true)?.name).toBe('publish')
    expect(bulkTransition(simple, false)?.name).toBe('unpublish')
  })

  it('finds the step into the live state when it starts in a state other than draft', () => {
    expect(bulkTransition(collection, true)?.name).toBe('approve')
    expect(bulkTransition(collection, false)?.name).toBe('unpublish')
  })

  it('skips a step that requires a comment', () => {
    const asking = { workflow, transitions: [transition('publish', ['draft'], 'published', { comment: 'required' })] }
    expect(bulkTransition(asking, true)).toBeUndefined()
  })
})
