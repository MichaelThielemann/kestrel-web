import type { InjectionKey, Ref } from 'vue'

/** A note an editor-level source attaches to one row of a repeater. */
export interface RowNote {
  text: string
  /** The key of the row's field the note describes. */
  field: string
  /** Lines listed under the text, such as the pages a rule redirects. */
  items?: string[]
  /** How many more lines than `items` there are. */
  more?: number
  /** `info` for a correction of the field's value; without it the note is a warning about it. */
  tone?: 'info'
}

/** What a field of a repeater row shows under its input. */
export interface FieldNotes {
  warning?: FieldNote
  /** The correction of its value on saving. */
  corrected?: string
}

/** The note of the current repeater row for one field of it, with the id its input names in `aria-describedby`. */
export interface FieldNote extends RowNote {
  id: string
}

/** The notes per repeater scope (the field key) and row index, read by the repeater that renders the rows. */
export const rowNotesKey = Symbol('kestrel.rowNotes') as InjectionKey<
  Readonly<Ref<Record<string, Record<number, readonly RowNote[]>>>>
>

/** The notes a field of the current repeater row shows under its input, by field key; the row provides them. */
export const fieldNoteKey = Symbol('kestrel.fieldNote') as InjectionKey<(fieldKey: string) => FieldNotes>
