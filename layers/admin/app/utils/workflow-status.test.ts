import { describe, expect, it } from 'vitest'
import { statusChoices, statusHint, statusLabel, withStatusWords } from './workflow-status'

const choices = [
  { value: 'draft', label: { en: 'Draft', de: 'Entwurf' } },
  { value: 'finished', label: { en: 'Finished', de: 'Fertig' } },
  { value: 'published', label: { en: 'Published', de: 'Veröffentlicht' } },
]

const workflow = { field: 'status', live: 'published', draft: 'draft', done: 'finished' }

function collection(overrides: { workflow?: typeof workflow | undefined; options?: Record<string, unknown> } = {}) {
  return {
    workflow: 'workflow' in overrides ? overrides.workflow : workflow,
    fields: {
      title: { type: 'text' as const, required: false, unique: false },
      status: { type: 'choice' as const, required: false, unique: false, options: overrides.options ?? { choices } },
    },
  }
}

describe('statusChoices', () => {
  it('reads the choices of the workflow field', () => {
    expect(statusChoices(collection())).toEqual(choices)
  })

  it('is empty without a workflow', () => {
    expect(statusChoices(collection({ workflow: undefined }))).toEqual([])
  })

  it('is empty when the workflow field carries no choices', () => {
    expect(statusChoices(collection({ options: {} }))).toEqual([])
  })

  it('skips entries that are not a value with a label', () => {
    expect(statusChoices(collection({ options: { choices: [choices[0], { value: 3 }, null, 'x'] } }))).toEqual([
      choices[0],
    ])
  })
})

describe('naming the workflow states a project left unlabelled', () => {
  const raw = [
    { value: 'draft', label: 'draft' },
    { value: 'finished', label: 'finished' },
    { value: 'published', label: 'published' },
    { value: 'archived', label: 'archived' },
  ]
  const word = (key: string) => `<${key}>`

  it('gives each unlabelled workflow state the words of the status chip and leaves other values as they are', () => {
    expect(statusChoices(collection({ options: { choices: raw } }), word)).toEqual([
      { value: 'draft', label: '<editorStatus.word.draft>' },
      { value: 'finished', label: '<editorStatus.word.finished>' },
      { value: 'published', label: '<editorStatus.word.published>' },
      { value: 'archived', label: 'archived' },
    ])
  })

  it('keeps the labels a project gave its states', () => {
    expect(statusChoices(collection(), word)).toEqual(choices)
  })

  it('names the choices of the workflow field in the form, and no other field', () => {
    const field = {
      type: 'choice' as const,
      required: false,
      unique: false,
      options: { choices: raw, display: 'select' },
    }
    expect(withStatusWords('status', field, workflow, word).options).toEqual({
      choices: statusChoices(collection({ options: { choices: raw } }), word),
      display: 'select',
    })
    expect(withStatusWords('kind', field, workflow, word)).toBe(field)
    expect(withStatusWords('status', field, undefined, word)).toBe(field)
  })

  it('names an unlabelled state in the hint next to a record that is not live', () => {
    expect(statusHint(collection({ options: { choices: raw } }), { status: 'draft' }, 'de', word)).toBe(
      '<editorStatus.word.draft>',
    )
  })
})

describe('statusLabel', () => {
  it('resolves the choice label in the admin language', () => {
    expect(statusLabel(choices, 'draft', 'de')).toBe('Entwurf')
    expect(statusLabel(choices, 'draft', 'en')).toBe('Draft')
  })

  it('falls back to the English label for an unknown language', () => {
    expect(statusLabel(choices, 'finished', 'fr')).toBe('Finished')
  })

  it('says the value in words when no choice carries it', () => {
    expect(statusLabel(choices, 'in-review', 'en')).toBe('In review')
  })
})

describe('statusHint', () => {
  it('is empty for a collection without a workflow', () => {
    expect(statusHint(collection({ workflow: undefined }), { id: 'a', status: 'draft' }, 'en')).toBeUndefined()
  })

  it('is empty for a live record', () => {
    expect(statusHint(collection(), { id: 'a', status: 'published' }, 'en')).toBeUndefined()
  })

  it('names the status of a draft in the admin language', () => {
    expect(statusHint(collection(), { id: 'a', status: 'draft' }, 'de')).toBe('Entwurf')
    expect(statusHint(collection(), { id: 'a', status: 'draft' }, 'en')).toBe('Draft')
  })

  it('names every other status that is not live by its own label', () => {
    expect(statusHint(collection(), { id: 'a', status: 'finished' }, 'de')).toBe('Fertig')
  })

  it('treats a missing status as a draft', () => {
    expect(statusHint(collection(), { id: 'a', status: null }, 'en')).toBe('Draft')
    expect(statusHint(collection(), { id: 'a' }, 'en')).toBe('Draft')
  })

  it('names a status without a matching choice by its value in words', () => {
    expect(statusHint(collection({ options: { choices: [] } }), { id: 'a', status: 'archived' }, 'en')).toBe('Archived')
  })

  it('follows a custom workflow mapping', () => {
    const custom = {
      workflow: { field: 'state', live: 'online', draft: 'wip' },
      fields: {
        state: {
          type: 'choice' as const,
          required: false,
          unique: false,
          options: {
            choices: [
              { value: 'wip', label: 'Work in progress' },
              { value: 'online', label: 'Online' },
            ],
          },
        },
      },
    }

    expect(statusHint(custom, { id: 'a', state: 'wip' }, 'en')).toBe('Work in progress')
    expect(statusHint(custom, { id: 'a', state: 'online' }, 'en')).toBeUndefined()
    expect(statusHint(custom, { id: 'a' }, 'en')).toBe('Work in progress')
  })
})
