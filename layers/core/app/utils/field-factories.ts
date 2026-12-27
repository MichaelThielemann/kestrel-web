import type { PropType } from 'vue'
import { boundConflicts } from '../../bound-keywords'
import { FieldOptionsError } from '../../field-options-error'
import { boundaryCast } from './cast'
import type { MediaAccept } from './media-accept'
import type { ImageSizeDecl } from './define-image-sizes'
import type {
  Condition,
  DateRangeFieldDefOptions,
  LayoutNode,
  LinkType,
  LinkValue,
  Localized,
  RichtextFieldDefOptions,
  SerializedField,
  TextRule,
} from '../types/kestrel'

export const KESTREL_FIELD = Symbol.for('kestrel.field')

export interface FieldProp<T> {
  type: PropType<T>
  required: boolean
  default?: T | (() => T) | null
  [KESTREL_FIELD]: SerializedField
}

export interface BaseFieldOptions {
  required?: boolean
  unique?: boolean
  label?: Localized
  /** Help text shown at the field. It is also copied to `options.hint`, which is deprecated and goes away in the next major release. */
  hint?: Localized
  default?: unknown
  condition?: Condition
}

type AnyFieldOptions = BaseFieldOptions & Record<string, unknown>

const BASE_KEYS = new Set(['required', 'unique', 'label', 'default', 'condition'])

function serialize(type: string, opts: BaseFieldOptions, extra?: Partial<SerializedField>): SerializedField {
  const field: SerializedField = { type, required: !!opts.required, unique: !!opts.unique, ...extra }
  if (opts.label !== undefined) field.label = opts.label
  if (opts.hint !== undefined) field.hint = opts.hint
  if (opts.default !== undefined) field.default = opts.default
  if (opts.condition !== undefined) field.condition = opts.condition
  const options: Record<string, unknown> = { ...(extra?.options ?? {}) }
  for (const [key, value] of Object.entries(opts)) {
    if (BASE_KEYS.has(key)) continue
    if (value !== undefined) options[key] = value
  }
  if (Object.keys(options).length) field.options = options
  const conflict = boundConflicts(type, options)[0]
  if (conflict !== undefined)
    throw new FieldOptionsError(
      `${type}Field: ${conflict.path === '' ? '' : `row field "${conflict.path}": `}${conflict.cause}; ${conflict.hint}`,
    )
  return field
}

const clone = <T>(value: T): T => boundaryCast<T>(JSON.parse(JSON.stringify(value)), 'json')

function prop<T>(field: SerializedField, ctor: unknown): FieldProp<T> {
  const type = field.required ? [ctor, null].flat() : ctor
  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- type is built from the built-in constructors (String, Number, Boolean, Object, Array) and null; Vue's PropType has no generic signature that infers T from a runtime constructor reference
  const declaration: FieldProp<T> = { type: type as PropType<T>, required: field.required, [KESTREL_FIELD]: field }
  if ('default' in field) {
    const value = field.default
    declaration.default = boundaryCast<FieldProp<T>['default']>(
      value !== null && typeof value === 'object' ? () => clone(value) : value,
      'json',
    )
  }
  return declaration
}

const ANY = [Object, Array, String, Number, Boolean]

export interface TextFieldOptions extends BaseFieldOptions {
  /** The fewest characters a text that is not empty has, checked by the admin and the server. An empty text counts as unset, which only `required` refuses. */
  minLength?: number
  /** The most characters the text has, checked by the admin and the server. */
  maxLength?: number
  multiline?: boolean
  /** Which input the field allows, checked by the admin and the server: `noEmptyContent`, `email`, `url` or a pattern in RE2 syntax with a description, which needs `maxLength`. An empty text breaks no rule. */
  rules?: TextRule[]
}
export const textField = (opts: TextFieldOptions = {}): FieldProp<string | null> =>
  prop(serialize('text', opts), String)

export type RichtextFieldOptions = BaseFieldOptions & RichtextFieldDefOptions
export const richtextField = (opts: RichtextFieldOptions = {}): FieldProp<string | null> =>
  prop(serialize('richtext', opts), String)

export interface SlugFieldOptions extends BaseFieldOptions {
  from?: string
  prefix?: string
}
export const slugField = (opts: SlugFieldOptions = {}): FieldProp<string | null> =>
  prop(serialize('slug', opts), String)

export interface NumberFieldOptions extends BaseFieldOptions {
  min?: number
  max?: number
  /** Whether the field takes whole numbers only, checked by the admin and the server. Default `true`, and `false` next to `decimals`; `integer: true` and `decimals` above 0 exclude each other. */
  integer?: boolean
  /** The most decimal places the field takes, from 0 to 100. A number with more is refused, never rounded; `0` means whole numbers. */
  decimals?: number
  unit?: string
  units?: string[]
}
/** A number field. @public */
export const numberField = (opts: NumberFieldOptions = {}): FieldProp<number | null> =>
  prop(serialize('number', opts), Number)

/** A boolean field. @public */
export const booleanField = (opts: BaseFieldOptions = {}): FieldProp<boolean | null> =>
  prop(serialize('boolean', opts), Boolean)

export interface DatetimeFieldOptions extends BaseFieldOptions {
  precision?: 'date' | 'datetime'
  /**
   * The name of a `timeZoneField` of the same block or repeater row whose zone the field is entered and shown in; the
   * admin draws that field's picker inside the date control and no longer lists it on its own. `null` in that field
   * means the site time zone. The stored value stays milliseconds since the epoch.
   */
  zoneField?: string
}
export const datetimeField = (opts: DatetimeFieldOptions = {}): FieldProp<number | null> =>
  prop(serialize('datetime', opts), Number)

export interface TimeFieldOptions extends BaseFieldOptions {
  /** The minutes between two entries of the list the editor picks from; any `HH:mm` can still be typed. Default 30. */
  step?: number
}
/** A time of day without a date or a time zone, stored as the text `HH:mm`; `null` when empty. @public */
export const timeField = (opts: TimeFieldOptions = {}): FieldProp<string | null> =>
  prop(serialize('time', opts), String)

/** An IANA time zone name such as `Europe/Berlin`; `null` means the site time zone. @public */
export const timeZoneField = (opts: BaseFieldOptions = {}): FieldProp<string | null> =>
  prop(serialize('timeZone', opts), String)

/** The value of a `dateRangeField` in mode `datetime` or `date`: both ends in milliseconds since the epoch, `null` for an open end. */
export interface DateRangeFieldValue {
  from: number | null
  to: number | null
}

/** The value of a `dateRangeField` in mode `time`: both ends as `HH:mm`, `null` for an open end. */
export interface TimeRangeFieldValue {
  from: string | null
  to: string | null
}

export type DateRangeFieldOptions = BaseFieldOptions & DateRangeFieldDefOptions
/** A range with a start and an end, entered as two fields From and To; `required` needs both ends. @public */
export function dateRangeField(
  opts: Omit<DateRangeFieldOptions, 'zoneField'> & { mode: 'time'; zoneField?: never },
): FieldProp<TimeRangeFieldValue | null>
export function dateRangeField(
  opts?: DateRangeFieldOptions & { mode?: 'datetime' | 'date' },
): FieldProp<DateRangeFieldValue | null>
export function dateRangeField(
  opts: DateRangeFieldOptions = {},
): FieldProp<DateRangeFieldValue | TimeRangeFieldValue | null> {
  return prop(serialize('dateRange', opts), Object)
}

export interface ChoiceFieldOptions extends BaseFieldOptions {
  choices: { value: string; label?: Localized }[]
  display?: 'select' | 'buttons' | 'checkboxes'
}
/** The limits of a multiple choice. */
export interface MultipleChoiceLimit {
  /** The fewest values a multiple choice that is not empty can hold, checked by the admin and by the server's schema of the block or collection. */
  min?: number
  /** The most values a multiple choice can hold, checked by the admin and by the server's schema of the block or collection. */
  max?: number
}
/** Options of a multiple choice whose chosen values the editor puts in order. `sortable` takes the place of `display`. */
export interface SortableChoiceFieldOptions extends BaseFieldOptions, MultipleChoiceLimit {
  choices: { value: string; label?: Localized }[]
  multiple: true
  /** Shows the chosen values as a list the editor reorders; the stored array keeps that order. */
  sortable: true
  display?: never
}
export function choiceField(
  opts: SortableChoiceFieldOptions | (ChoiceFieldOptions & MultipleChoiceLimit & { multiple: true; sortable?: false }),
): FieldProp<string[] | null>
export function choiceField(opts: ChoiceFieldOptions & { multiple?: false; sortable?: false }): FieldProp<string | null>
export function choiceField(
  opts: (ChoiceFieldOptions | Omit<SortableChoiceFieldOptions, 'multiple' | 'sortable'>) &
    MultipleChoiceLimit & { multiple?: boolean; sortable?: boolean },
): FieldProp<string | string[] | null> {
  if (opts.sortable && !opts.multiple) throw new FieldOptionsError('choiceField: `sortable` needs `multiple: true`')
  if (opts.max !== undefined && !opts.multiple) throw new FieldOptionsError('choiceField: `max` needs `multiple: true`')
  if (opts.min !== undefined && !opts.multiple) throw new FieldOptionsError('choiceField: `min` needs `multiple: true`')
  if (opts.sortable && opts.display !== undefined)
    throw new FieldOptionsError('choiceField: `sortable` shows its own list; drop `display`')
  return prop(serialize('choice', opts), opts.multiple ? Array : String)
}

export interface LinkFieldOptions extends BaseFieldOptions {
  types?: LinkType[]
  collections?: string[]
}
export const linkField = (opts: LinkFieldOptions = {}): FieldProp<LinkValue | null> =>
  prop(serialize('link', opts), Object)

export interface MediaFieldOptions extends BaseFieldOptions {
  /** The files the field takes: `"any"` (default), `"image"`, or media types and `type/*` wildcards such as `["video/*"]`. */
  accept?: MediaAccept
  /** With `multiple: true`, the fewest files a list that is not empty holds, checked by the admin and the server. An empty list counts as unset, which only `required` refuses. */
  min?: number
  /**
   * With `multiple: true`, the most files the field holds: the admin blocks adding past it, and the block schema and
   * the collection schema the preset derives make the server refuse a write above it. A document stored above it
   * cannot be saved until files are removed; `kestrel upgrade data` lists them.
   */
  max?: number
  /**
   * The sizes the site shows this field's picture in, written as at a block or given by name: a size of
   * `app/image-sizes.ts` or one another field or block declares. The admin points out a chosen picture that is
   * smaller than the largest width and height among them; it refuses nothing.
   */
  imageSizes?: (Omit<ImageSizeDecl, 'label'> | string)[]
  /** `false` leaves out the hint about a picture that is too small, for a layout that never stretches one. */
  sizeHint?: boolean
}
export function mediaField(opts: MediaFieldOptions & { multiple: true }): FieldProp<string[] | null>
export function mediaField(
  opts?: Omit<MediaFieldOptions, 'min' | 'max'> & { multiple?: false },
): FieldProp<string | null>
export function mediaField(opts: MediaFieldOptions & { multiple?: boolean } = {}): FieldProp<string | string[] | null> {
  return prop(serialize('media', opts, { single: !opts.multiple }), opts.multiple ? Array : String)
}

export interface RelationFieldOptions extends BaseFieldOptions {
  collection: string
  labelField?: string
}
/** The limits of a relation with `many: true`. */
export interface RelationListLimit {
  /** The fewest entries a list that is not empty holds, checked by the server. An empty list counts as unset, which only `required` refuses. */
  min?: number
  /** The most entries the list holds, checked by the server. */
  max?: number
}
export function relationField(
  opts: RelationFieldOptions & RelationListLimit & { many: true },
): FieldProp<string[] | null>
export function relationField(opts: RelationFieldOptions & { many?: false }): FieldProp<string | null>
export function relationField(
  opts: RelationFieldOptions & RelationListLimit & { many?: boolean },
): FieldProp<string | string[] | null> {
  const { collection, many, labelField, ...rest } = opts
  if (typeof collection !== 'string' || !collection)
    throw new FieldOptionsError('relationField requires a `collection` (the target collection name)')
  for (const limit of ['min', 'max'] as const)
    if (opts[limit] !== undefined && !many)
      throw new FieldOptionsError(`relationField: \`${limit}\` needs \`many: true\``)
  const relation: SerializedField['relation'] = { collection, many: !!many }
  if (labelField) relation.labelField = labelField
  return prop(serialize('relation', rest, { single: !many, relation }), many ? Array : String)
}

/** A field holding any JSON value. @public */
export const jsonField = (opts: BaseFieldOptions = {}): FieldProp<unknown> => prop(serialize('json', opts), ANY)

export interface RepeaterFieldOptions extends BaseFieldOptions {
  fields: Record<string, FieldProp<unknown> | SerializedField>
  fieldLayout?: LayoutNode[]
  /** The fewest rows a non-empty list can be saved with; an empty list counts as unset. Checked by the admin and the server. */
  min?: number
  /**
   * The most rows the list holds: the admin blocks adding past it, and the block schema and the collection schema the
   * preset derives make the server refuse a write above it. A document stored above it cannot be saved until rows
   * are removed; `kestrel upgrade data` lists them.
   */
  max?: number
}
export function repeaterField(opts: RepeaterFieldOptions): FieldProp<Record<string, unknown>[] | null> {
  const { fields, ...rest } = opts
  return prop(serialize('repeater', rest, { options: { fields: unwrapFields(fields) } }), Array)
}

function unwrapFields(fields: Record<string, unknown>): Record<string, SerializedField> {
  const out: Record<string, SerializedField> = {}
  for (const [name, value] of Object.entries(fields)) {
    out[name] =
      value && typeof value === 'object' && KESTREL_FIELD in value
        ? boundaryCast<SerializedField>(boundaryCast<Record<symbol, unknown>>(value, 'json')[KESTREL_FIELD], 'json')
        : boundaryCast<SerializedField>(value, 'json')
  }
  return out
}

export function field(type: string, opts: AnyFieldOptions = {}): FieldProp<unknown> {
  return prop(serialize(type, opts), ANY)
}
