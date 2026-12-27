import { describe, expect, it } from 'vitest'
import type { AdminTransition } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import {
  bulkSteps,
  layoutTransitions,
  missedReason,
  scheduleBlock,
  stateLabel,
  transitionIcon,
  transitionLabel,
  transitionViews,
  type Block,
} from './workflow-transitions'

const t = (key: string, params?: Record<string, unknown>): string => {
  const text = (en as Record<string, string>)[key] ?? key
  return text.replace(/\{(\w+)\}/g, (_m, name: string) => String(params?.[name] ?? ''))
}

const run: AdminTransition['run'] = { method: 'POST', path: '/x' }
const transition = (
  name: string,
  from: string[],
  to: string,
  extra: Partial<AdminTransition> = {},
): AdminTransition => ({ name, from, to, comment: 'none', run, ...extra })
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
    const views = transitionViews(
      collection,
      'review',
      [
        { transition: 'approve', to: 'published', blocked: { code: 'sameActor' } },
        { transition: 'reject', to: 'draft', blocked: null },
      ],
      t,
      'en',
    )
    expect(views[0]).toMatchObject({ available: false, reason: 'Another person has to do this step.' })
    expect(views[1]).toMatchObject({ available: true, reason: '' })
  })

  it('names the language whose required fields are empty', () => {
    const views = transitionViews(
      collection,
      'review',
      [{ transition: 'approve', to: 'published', blocked: { code: 'incomplete', details: { locale: 'de' } } }],
      t,
      'en',
    )
    expect(views[0]?.reason).toBe('Required fields in DE are still empty.')
  })

  it('names the language of a text that is not read, where the collection has languages', () => {
    const reason = (code: string, details: Record<string, unknown>) =>
      transitionViews(
        collection,
        'review',
        [{ transition: 'approve', to: 'published', blocked: { code, details } }],
        t,
        'en',
      )[0]?.reason
    expect(reason('markup-too-deep', { field: 'body', path: '/body/0/props/body', locale: 'de' })).toBe(
      'A text in DE has more HTML elements inside each other than allowed.',
    )
    expect(reason('markup-too-deep', { field: 'body', path: '/body/0/props/body' })).toBe(
      'A text has more HTML elements inside each other than allowed.',
    )
    expect(reason('frames-too-complex', { locale: 'de' })).toContain('iframe')
  })

  it('names the field of such a text and the fix for a step to be planned', () => {
    const schema = {
      fields: { intro: { type: 'richtext', label: 'Introduction', required: false, unique: false } },
      blocks: [],
    }
    const block = { code: 'markup-too-deep', details: { field: 'intro', path: '/intro', locale: 'de' } }
    expect(scheduleBlock(block, {}, schema, 'en', t, 'en')).toEqual({
      lead: 'As things stand the step would not run.',
      cause: 'Introduction (DE): The text has more HTML elements inside each other than allowed.',
      fix: 'Paste the text again without its formatting and save before the planned time.',
    })
    expect(scheduleBlock(block, {}, schema, 'en', t, 'de').cause).toBe(
      'Introduction: The text has more HTML elements inside each other than allowed.',
    )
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

describe('transitionIcon', () => {
  const step = (from: string[], to: string) => ({ name: 'step', from, to, comment: 'none' as const })

  it('tells going live, leaving the live state and every other step apart', () => {
    expect(transitionIcon(step(['draft'], 'live'), 'live')).toBe('upload')
    expect(transitionIcon(step(['live'], 'draft'), 'live')).toBe('globe-off')
    expect(transitionIcon(step(['draft'], 'review'), 'live')).toBe('check')
    expect(transitionIcon(step(['draft'], 'review'), undefined)).toBe('check')
  })

  it('gives reopening an icon of its own, apart from marking as done', () => {
    expect(transitionIcon({ ...step(['done'], 'draft'), name: 'reopen' }, 'published')).toBe('pencil')
    expect(transitionIcon({ ...step(['draft'], 'done'), name: 'finish' }, 'published')).toBe('check')
  })
})

describe('layoutTransitions schedule', () => {
  const schedule = { method: 'PUT' as const, path: '/x/schedule' }

  it('offers to plan exactly the steps whose schedule the server serves', () => {
    const planned = {
      workflow,
      transitions: [
        transition('publish', ['draft'], 'published', { schedule }),
        transition('unpublish', ['published'], 'draft'),
        transition('reopen', ['published'], 'draft', { comment: 'required', schedule }),
      ],
    }
    const layout = layoutTransitions(transitionViews(planned, 'published', null, t, 'en'), 'published')
    expect(layout.schedulable.map((view) => view.transition.name)).toEqual(['reopen'])
    const open = layoutTransitions(transitionViews(planned, 'draft', null, t, 'en'), 'published')
    expect(open.schedulable.map((view) => view.transition.name)).toEqual(['publish'])
  })
})

describe('bulkSteps', () => {
  it('offers every step the caller may run and marks the ones that take entries live', () => {
    const steps = bulkSteps(collection, t, 'en')
    expect(steps.map((step) => [step.transition.name, step.toLive])).toEqual(
      collection.transitions
        .filter((entry) => entry.run !== undefined)
        .map((entry) => [entry.name, entry.to === 'published']),
    )
  })

  it('keeps a step that asks for a comment', () => {
    const asking = { workflow, transitions: [transition('publish', ['draft'], 'published', { comment: 'required' })] }
    expect(bulkSteps(asking, t, 'en').map((step) => step.transition.name)).toEqual(['publish'])
  })

  it('leaves out a step the caller may not run', () => {
    const limited = { workflow, transitions: [{ ...transition('publish', ['draft'], 'published'), run: undefined }] }
    expect(bulkSteps(limited, t, 'en')).toEqual([])
  })
})

describe('a step blocked by an empty field the account does not see', () => {
  const block: Block = {
    code: 'incomplete',
    details: { reason: 'kept-required', message: 'server words', gaps: [], total: 0 },
  }

  it('is explained without a place, on the step and on its plan', () => {
    expect(
      transitionViews(collection, 'draft', [{ transition: 'submit', to: 'review', blocked: block }], t, 'en')[0],
    ).toMatchObject({
      available: false,
      reason: `${en['workflow.blocked.kept-required']}\nFix: ${en['workflow.blocked.kept-required.fix']}`,
    })
    expect(scheduleBlock(block, {}, { fields: {}, blocks: [] }, 'en', t, 'en')).toEqual({
      lead: en['workflow.scheduleNotLive'],
      cause: en['workflow.blocked.kept-required'],
      fix: en['workflow.scheduleFix.kept-required'],
    })
  })
})

describe('missedReason of a text that is not read', () => {
  it.each(['markup-too-deep', 'frames-too-complex', 'formatting-too-complex'])(
    'has a cause and a fix for %s',
    (code) => {
      const { cause, fix } = missedReason(
        { code, details: { field: 'body', path: '/body' } },
        'en',
        catalogTranslate('en'),
        'en',
      )
      expect(cause).toBe((en as Record<string, string>)[`workflow.blocked.${code}`])
      expect(fix).toBe((en as Record<string, string>)[`workflow.missedFix.${code}`])
    },
  )
})

describe('missedReason', () => {
  const said = (block: Block | null, lang: 'de' | 'en', locale: string | undefined = 'en') =>
    missedReason(block, locale, catalogTranslate(lang), lang)

  it.each<[Block, { cause: string; fix?: string }, { cause: string; fix?: string }]>([
    [
      { code: 'incomplete', details: { locale: 'de', total: 3 } },
      { cause: 'Zum Termin waren Pflichtfelder leer (3).', fix: 'Felder ausfüllen, neu planen.' },
      { cause: 'Required fields were empty at that time (3).', fix: 'Fill in the fields, schedule again.' },
    ],
    [
      { code: 'incomplete', details: { locale: 'de' } },
      { cause: 'Zum Termin waren Pflichtfelder leer.', fix: 'Felder ausfüllen, neu planen.' },
      { cause: 'Required fields were empty at that time.', fix: 'Fill in the fields, schedule again.' },
    ],
    [
      { code: 'incomplete', details: { reason: 'kept-required', gaps: [], total: 0 } },
      {
        cause: 'Zum Termin war ein Pflichtfeld leer, das dieses Konto nicht sieht.',
        fix: 'Feld von einem Konto ausfüllen lassen, das alle Felder sieht, neu planen.',
      },
      {
        cause: 'A required field was empty at that time that this account does not see.',
        fix: 'Have an account that sees every field fill it in, schedule again.',
      },
    ],
    [
      { code: 'defaultLocale', details: { locale: 'de' } },
      { cause: 'Die Fassung in DE hatte den nötigen Status noch nicht.', fix: 'Erst die Fassung in DE weiterführen.' },
      { cause: 'The DE version did not have the required status yet.', fix: 'Move the DE version on first.' },
    ],
    [
      { code: 'sameActor' },
      { cause: 'Planung und vorheriger Schritt kamen von derselben Person.', fix: 'Andere Person planen lassen.' },
      { cause: 'The same person scheduled this and did the step before.', fix: 'Have another person schedule it.' },
    ],
    [
      { code: 'unknownActor' },
      {
        cause: 'Nicht erfasst, wer den vorherigen Schritt ausgeführt hat.',
        fix: 'Vorherigen Schritt wiederholen, neu planen.',
      },
      { cause: 'It is not recorded who did the step before.', fix: 'Repeat that step, schedule again.' },
    ],
    [
      { code: 'state' },
      { cause: 'Der Status des Eintrags ließ diesen Schritt nicht zu.', fix: 'Bei Bedarf neu planen.' },
      { cause: 'The status of the entry did not allow this step.', fix: 'Schedule again if needed.' },
    ],
    [
      { code: 'late', details: { latenessSeconds: 86_400 } },
      {
        cause: 'Der Server kam erst mehr als 24 Stunden nach dem Termin dazu.',
        fix: 'Jetzt ausführen oder neu planen.',
      },
      {
        cause: 'The server got to it more than 24 hours after the scheduled time.',
        fix: 'Run it now or schedule again.',
      },
    ],
    [
      { code: 'gone' },
      { cause: 'Der Eintrag oder seine Fassung in EN existierte nicht mehr.' },
      { cause: 'The entry or its EN version no longer existed.' },
    ],
  ])('states the cause of %j and apart from it what to do, in both languages', (block, german, english) => {
    expect(said(block, 'de')).toEqual(german)
    expect(said(block, 'en')).toEqual(english)
  })

  it('names no language for an entry that has no translations', () => {
    expect(missedReason({ code: 'gone' }, undefined, catalogTranslate('en'), 'en')).toEqual({
      cause: 'The entry no longer existed.',
    })
  })

  it.each([{ code: 'invalid' }, { code: 'quota' }, { code: 'late' }, null])(
    'calls the cause of %j unknown and says who can look into it',
    (block) => {
      expect(said(block, 'en')).toEqual({ cause: 'Cause unknown.', fix: 'An administrator can check this.' })
      expect(said(block, 'de')).toEqual({ cause: 'Ursache unbekannt.', fix: 'Ein Administrator kann das prüfen.' })
    },
  )
})
