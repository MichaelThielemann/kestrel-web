import type { FieldDef } from '#kestrel-admin/types/kestrel'
import type { RowErrorMap } from './row-errors'

export interface FieldOption {
  value: string
  label: string
  /** Short text shown as a badge behind the label; it is not searched and is read as part of the option name. */
  hint?: string
  /** Muted text behind the label, such as a slug or a folder; it is read as part of the option name. */
  detail?: string
  /** Marks a stand-in label (loading, not found, not loaded) that is not a record title; it is shown in a muted tone. */
  placeholder?: boolean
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
  rowErrors?: RowErrorMap
  disabled?: boolean
  id?: string
  /** The `timeZone` field a date field names in `zoneField`; absent for a field without one. The date field reports a change of the zone with `update:zone`. */
  zone?: FieldZone
}

/** The `timeZone` field beside a date field, which the date field draws inside its own control. */
export interface FieldZone {
  /** The stored zone, an IANA name; `null` for the site time zone, or for no zone chosen yet when `required`. */
  value: string | null
  required: boolean
  error?: string | null
}
