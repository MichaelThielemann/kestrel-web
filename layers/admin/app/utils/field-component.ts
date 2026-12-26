import type { FieldDef } from '#kestrel-admin/types/kestrel'
import type { RowErrorMap } from './row-errors'

export interface FieldOption {
  value: string
  label: string
  /** Short text shown as a badge behind the label; it is not searched and is read as part of the option name. */
  hint?: string
  /** Muted text behind the label, such as a slug, a folder or the offset of a time zone; it is read as part of the option name. */
  detail?: string
  /** Marks a stand-in label (loading, not found, not loaded) that is not a record title; it is shown in a muted tone. */
  placeholder?: boolean
  /** Marks the stand-in for a record that does not exist; it is shown in the tone of a value, not muted. */
  missing?: boolean
  /** Listed, but not to be chosen now, such as while the field holds as many entries as it may. */
  disabled?: boolean
  /** Heading the option is listed under in the open list; options without one come first, without a heading. */
  group?: string
}

export interface FieldComponentProps {
  field: FieldDef
  name: string
  /** The field's key in the record; `name` is the resolved label. */
  fieldKey?: string
  locale: string
  /** The help text of the field, already resolved to the current language. */
  hint?: string
  error?: string | null
  /** What the field still needs before the entry can go live, for a required field that is stored empty; shown as a warning, because a draft can be saved without it. */
  gap?: string | null
  rowErrors?: RowErrorMap
  /** The required places of repeater rows that a saved draft still leaves empty. */
  rowGaps?: RowErrorMap
  disabled?: boolean
  id?: string
  /** The `timeZone` field a date field names in `zoneField`; absent for a field without one. The form draws the zone control once, above the first date field that names it. */
  zone?: FieldZone
}

/** The `timeZone` field beside a date field, as far as the date field needs it to read the date. */
export interface FieldZone {
  /** The stored zone, an IANA name; `null` for the site time zone, or for no zone chosen yet when `required`. */
  value: string | null
  required: boolean
}
