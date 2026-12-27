import { describe, expect, it } from 'vitest'
import { saveButtonState, saveButtonWords } from './save-button-state'

const stored = { saving: false, dirty: false, canSave: false, neverSaved: false, gone: false }

describe('saveButtonState', () => {
  it.each([
    ['a stored entry without changes', {}, { state: 'saved', off: true }],
    ['changes', { dirty: true, canSave: true }, { state: 'save', off: false }],
    ['a save running', { dirty: true, canSave: true, saving: true }, { state: 'saving', off: true }],
    ['a missing translation, which saving creates', { canSave: true }, { state: 'save', off: false }],
    ['changes nothing may be saved of', { dirty: true }, { state: 'save', off: true }],
    ['a new entry without input', { canSave: true, neverSaved: true }, { state: 'save', off: true }],
    ['a new entry with input', { canSave: true, dirty: true, neverSaved: true }, { state: 'save', off: false }],
    ['a deleted entry that can be created again', { canSave: true, gone: true }, { state: 'save', off: false }],
    ['a deleted entry that cannot', { gone: true }, { state: 'save', off: true }],
    ['a form never stored that nothing may be saved of', { notStored: true }, { state: 'save', off: true }],
  ])('is right for %s', (_name, form, expected) => {
    expect(saveButtonState({ ...stored, ...form })).toMatchObject(expected)
  })

  it.each([
    ['a stored entry', {}, undefined],
    ['a new entry', { neverSaved: true }, 'new'],
    ['a form not stored in its language', { notStored: true, canSave: true }, 'new'],
    ['a deleted entry', { gone: true, notStored: true }, 'gone'],
  ])('says what is stored behind %s', (_name, form, absent) => {
    expect(saveButtonState({ ...stored, ...form }).absent).toBe(absent)
  })
})

describe('saveButtonWords', () => {
  const t = (key: string) => key

  it.each([
    ['a plain save', { gone: false, canRecreate: false, intoCopy: false }, {}],
    [
      'a save into the working copy',
      { gone: false, canRecreate: false, intoCopy: true },
      { name: 'workingCopy.saveName' },
    ],
    [
      'a deleted entry that can be created again, whatever it saved into',
      { gone: true, canRecreate: true, intoCopy: true },
      { label: 'editor.conflictRecreate' },
    ],
    ['a deleted entry that cannot', { gone: true, canRecreate: false, intoCopy: false }, {}],
  ])('words %s', (_name, form, words) => {
    expect(saveButtonWords(t, form)).toEqual(words)
  })
})
