/**
 * The field types kestrel-web builds in on top of the content module's storage types. A collection field names one
 * like a type of its own declaration; `defineFieldTypes` refuses their names.
 */
export const BUILTIN_FIELD_TYPE_NAMES = ['dateRange', 'time', 'timeZone'] as const

/** The field types the admin ships an editing component for. */
export const ADMIN_FIELD_TYPES = [
  'text',
  'slug',
  'richtext',
  'number',
  'boolean',
  'datetime',
  ...BUILTIN_FIELD_TYPE_NAMES,
  'choice',
  'link',
  'media',
  'relation',
  'repeater',
  'json',
] as const

/** The text of a time of day a `time` field and a `dateRange` field in mode `time` store, `HH:mm`. */
export const TIME_OF_DAY_PATTERN = '^([01][0-9]|2[0-3]):[0-5][0-9]$'
