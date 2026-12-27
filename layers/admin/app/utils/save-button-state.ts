/** What a save button says: that there is something to save, that it is being saved, or that nothing is left to save. */
export type SaveButtonState = 'save' | 'saving' | 'saved'

/** What a save button needs to know about its form; `neverSaved` is an entry that was not stored yet. */
export interface SaveButtonForm {
  saving: boolean
  dirty: boolean
  canSave: boolean
  neverSaved: boolean
  /** The entry is not stored in the edited language, though it is not new. */
  notStored?: boolean
  gone: boolean
}

/** Why there is nothing stored behind a form: it never was, or it was deleted. */
export type FormAbsence = 'new' | 'gone'

/** What a save button and the status beside it say of one form. */
export interface SaveButtonWord {
  state: SaveButtonState
  /** Pressing the button does nothing. */
  off: boolean
  absent?: FormAbsence
}

function buttonOf(form: SaveButtonForm): Pick<SaveButtonWord, 'state' | 'off'> {
  if (form.saving) return { state: 'saving', off: true }
  if (form.gone) return { state: 'save', off: !form.canSave }
  if (form.neverSaved) return { state: 'save', off: !(form.canSave && form.dirty) }
  if (form.notStored === true) return { state: 'save', off: !form.canSave }
  if (form.canSave) return { state: 'save', off: false }
  return form.dirty ? { state: 'save', off: true } : { state: 'saved', off: true }
}

/** What the save button is called where it does more than save the entry: it creates a deleted one again, or stores into the working copy. */
export function saveButtonWords(
  t: (key: 'editor.conflictRecreate' | 'workingCopy.saveName') => string,
  form: { gone: boolean; canRecreate: boolean; intoCopy: boolean },
): { label?: string; name?: string } {
  if (form.gone && form.canRecreate) return { label: t('editor.conflictRecreate') }
  return form.intoCopy ? { name: t('workingCopy.saveName') } : {}
}

/** The word of a form's save button, whether pressing it does nothing, and whether the form is stored at all. */
export function saveButtonState(form: SaveButtonForm): SaveButtonWord {
  const button = buttonOf(form)
  if (form.gone) return { ...button, absent: 'gone' }
  return form.neverSaved || form.notStored === true ? { ...button, absent: 'new' } : button
}
