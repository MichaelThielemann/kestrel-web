import type { InjectionKey, Ref } from 'vue'

/** A note an editor-level source attaches to one row of a repeater. */
export interface RowNote {
  text: string
  /** The key of the row's field the note describes. */
  field: string
}

/** The notes per repeater scope (the field key) and row index, read by the repeater that renders the rows. */
export const rowNotesKey = Symbol('kestrel.rowNotes') as InjectionKey<Ref<Record<string, Record<number, RowNote>>>>

/** The ids a field of the current repeater row names in `aria-describedby`, by field key; the row's note provides it. */
export const fieldNoteIdsKey = Symbol('kestrel.fieldNoteIds') as InjectionKey<(fieldKey: string) => string | undefined>
