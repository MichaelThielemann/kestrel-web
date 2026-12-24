/** What a save button says: that there is something to save, that it is being saved, or that nothing is left to save. */
export type SaveButtonState = 'save' | 'saving' | 'saved'

/** What a save button needs to know about its form; `neverSaved` is an entry that was not stored yet. */
export interface SaveButtonForm {
  saving: boolean
  dirty: boolean
  canSave: boolean
  neverSaved: boolean
  gone: boolean
}

/** The word of a form's save button and whether pressing it does nothing. */
export function saveButtonState(form: SaveButtonForm): { state: SaveButtonState, off: boolean } {
  if (form.saving) return { state: 'saving', off: true }
  if (form.gone) return { state: 'save', off: !form.canSave }
  if (form.neverSaved) return { state: 'save', off: !(form.canSave && form.dirty) }
  if (form.canSave) return { state: 'save', off: false }
  return form.dirty ? { state: 'save', off: true } : { state: 'saved', off: true }
}
