import type { ImageSize } from '../utils/define-image-sizes'
import type { MediaAccept } from '../utils/media-accept'
import type { CollectionVerb } from '#kestrel/pipelines'
import type { ADMIN_FIELD_TYPES } from '../../field-type-names'

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

export interface Capability {
  method: HttpMethod
  /** Relative to the API mount path. `:name` and a trailing `*name` are placeholders, as in the HTTP trigger. */
  path: string
  /** The `limit` maximum the route's list step declares in its query schema; absent when the route declares none. */
  maxLimit?: number
}

export type CollectionCapabilities = Partial<Record<CollectionVerb, Capability>>

export type FieldType = (typeof ADMIN_FIELD_TYPES)[number] | (string & {})

export type Localized = string | Record<string, string>

export type ConditionScalar = string | number | boolean | null

export interface ConditionOperator {
  eq?: ConditionScalar
  ne?: ConditionScalar
  gt?: number | string
  gte?: number | string
  lt?: number | string
  lte?: number | string
  in?: ConditionScalar[]
  notIn?: ConditionScalar[]
  regexp?: string
  empty?: boolean
}

export interface ConditionRule {
  field: string
  is?: ConditionScalar
  op?: ConditionOperator
}

export type Condition = ConditionRule | { and: Condition[] } | { or: Condition[] } | { not: Condition }

export type LinkType = 'internal' | 'external' | 'email' | 'tel'

export type LinkValue =
  | { type: 'internal'; collection: string; id: string; hash?: string; label?: string | null }
  | { type: 'external'; url: string; label?: string | null }
  | { type: 'email'; email: string; label?: string | null }
  | { type: 'tel'; tel: string; label?: string | null }

interface BaseFieldDef {
  required?: boolean
  default?: unknown
  unique?: boolean
  label?: Localized
  hint?: Localized
  condition?: Condition

  localized?: boolean

  storageType?: FieldType
}

export type LayoutTrack = number | string
export interface LayoutRow {
  kind: 'row'
  fields: string[]
  tracks: LayoutTrack[]
}
export interface LayoutGroup {
  kind: 'group'
  label: Localized
  hint?: Localized
  rows: LayoutRow[]
}
export type LayoutNode = LayoutRow | LayoutGroup

export type DatetimeFieldDefOptions = {
  precision?: 'date' | 'datetime'
  /** The `timeZone` field of the same record or block whose zone the field is entered and shown in; `null` there means the site time zone. */
  zoneField?: string
}

export type DateRangeFieldDefOptions = {
  /**
   * `datetime` (default): two points in time in milliseconds since the epoch, entered in the site time zone. `date`:
   * whole days, From stored as the start and To as the last millisecond of its day in the site time zone. `time`: two
   * times of day as `HH:mm`, without a date or a time zone, both on the same day. In every mode To must not lie before From; equal
   * ends are a valid range.
   */
  mode?: 'datetime' | 'date' | 'time'
  /** The `timeZone` field of the same record or block whose zone both ends are entered and shown in; refused in mode `time`. */
  zoneField?: string
  /** The label of the start input; default the admin's own "From". */
  fromLabel?: Localized
  /** The label of the end input; default the admin's own "To". */
  toLabel?: Localized
}

/** The formats a `richtext` field can offer besides headings; `link` covers the external and the internal link button. */
export const RICHTEXT_FORMATS = [
  'bold',
  'italic',
  'underline',
  'strike',
  'code',
  'highlight',
  'subscript',
  'superscript',
  'link',
  'bulletList',
  'orderedList',
  'blockquote',
  'codeBlock',
  'horizontalRule',
] as const
export type RichtextFormat = (typeof RICHTEXT_FORMATS)[number]
export type RichtextHeadingLevel = 1 | 2 | 3 | 4 | 5 | 6

/** A pattern in RE2 syntax the value must hold a match of; `description` says what is allowed, at the field and in the message. */
export type PatternFieldRule = { pattern: string; description: Localized }
/** A rule on the input of a text field: a built-in one by name, or a pattern, which needs `maxLength` beside it. */
export type TextRule = 'noEmptyContent' | 'email' | 'url' | PatternFieldRule
/** A rule on the input of a rich text field. */
export type RichtextRule = 'noEmptyContent'

export type TextFieldDefOptions = {
  minLength?: number
  maxLength?: number
  multiline?: boolean
  /** Which input the field allows, checked by the admin and the server. An empty text breaks no rule, which only `required` refuses. */
  rules?: TextRule[]
}

export type RichtextFieldDefOptions = {
  /** Which input the field allows, checked by the admin and the server. */
  rules?: RichtextRule[]
  /** Heading levels the editor offers; `[]` offers the paragraph only. Absent: H1 to H6. */
  headings?: RichtextHeadingLevel[]
  /** Formats the editor offers and keeps; absent: all of them. */
  formats?: RichtextFormat[]
}

export type FieldDef =
  | (BaseFieldDef & { type: 'text'; options?: TextFieldDefOptions })
  | (BaseFieldDef & { type: 'slug'; options?: { from?: string; prefix?: string } })
  | (BaseFieldDef & { type: 'richtext'; options?: RichtextFieldDefOptions })
  | (BaseFieldDef & {
      type: 'number'
      options?: { min?: number; max?: number; integer?: boolean; decimals?: number; unit?: string; units?: string[] }
    })
  | (BaseFieldDef & { type: 'boolean' })
  | (BaseFieldDef & { type: 'datetime'; options?: DatetimeFieldDefOptions })
  | (BaseFieldDef & { type: 'dateRange'; options?: DateRangeFieldDefOptions })
  | (BaseFieldDef & { type: 'time'; options?: { step?: number } })
  | (BaseFieldDef & { type: 'timeZone' })
  | (BaseFieldDef & {
      type: 'choice'
      options: {
        choices: { label: Localized; value: string }[]
        multiple?: boolean
        min?: number
        max?: number
        sortable?: boolean
        display?: 'select' | 'buttons' | 'checkboxes'
      }
    })
  | (BaseFieldDef & { type: 'link'; options?: { types?: LinkType[]; collections?: string[] } })
  | (BaseFieldDef & {
      type: 'media'
      options?: {
        multiple?: boolean
        accept?: MediaAccept
        min?: number
        max?: number
        imageSizes?: string[]
        sizeHint?: boolean
      }
    })
  | (BaseFieldDef & {
      type: 'relation'
      relation: { collection: string; many?: boolean; labelField?: string }
      options?: { min?: number; max?: number }
    })
  | (BaseFieldDef & {
      type: 'repeater'
      options: { fields: Record<string, FieldDef>; fieldLayout?: LayoutNode[]; min?: number; max?: number }
    })
  | (BaseFieldDef & { type: 'json' })
  | (BaseFieldDef & { type: string & {}; options?: Record<string, unknown> })

export type FieldOf<T extends FieldType> = [Extract<FieldDef, { type: T }>] extends [never]
  ? FieldDef
  : Extract<FieldDef, { type: T }>

export function fieldIs<T extends FieldType>(field: FieldDef, type: T): field is FieldOf<T> {
  return field.type === type
}

export interface SerializedField {
  type: FieldType
  storageType?: FieldType
  required: boolean
  unique: boolean
  label?: Localized
  hint?: Localized
  localized?: boolean
  single?: boolean
  options?: Record<string, unknown>
  relation?: { collection: string; many: boolean; labelField?: string }
  default?: unknown
  condition?: Condition
  /** The JSON Schema the server checks the value with, for a collection field stored as `json`; absent where the blocks of the site state it. */
  schema?: Record<string, unknown>
}

export interface Workflow {
  field: string
  live: string
  draft: string
  done?: string
}

/** The admin texts of a workflow's states and transitions that have no built-in text. */
export interface WorkflowLabels {
  states?: Record<string, Localized>
  transitions?: Record<string, Localized>
}

/** Why a transition cannot run now, as `workflow@1` reports it; `code` is an open set. */
export interface TransitionBlock {
  code: string
  details?: Record<string, unknown>
}

/** One transition of a collection's workflow, with the capabilities the caller holds on its pipelines. */
export interface AdminTransition {
  name: string
  from: string[]
  to: string
  comment: 'none' | 'optional' | 'required'
  /** Absent: the caller may not run the transition. */
  run?: Capability
  /** Absent: the transition is not schedulable, or the caller may not plan it. */
  schedule?: Capability
  /** Absent: the transition is not schedulable, or the caller may not remove its plan. */
  unschedule?: Capability
  /** The route that starts the transition on many entries as a job the server runs. Absent without the `bulk` feature, or when the caller may not start it: it then runs entry by entry. */
  bulk?: Capability
}

export interface SerializedAction {
  name: string
  route: { url: string; method: 'GET' | 'POST' }
  kind: 'bulk' | 'record' | 'both'
  label?: Localized
  icon?: string
  confirm?: boolean
}

export interface SerializedCollection {
  name: string
  mode: 'multi' | 'single'
  translatable: boolean
  routed: boolean
  published: boolean
  hasSlug: boolean
  seo: boolean
  status: boolean
  layoutField: boolean
  blocks: {
    enabled: boolean
    /** Whether an editor may hide a block of this collection: every public read leaves hidden blocks out and the read the editor loads from keeps them. Absent when not. */
    hideable?: boolean
  }
  editor: string
  nav: boolean
  placement: 'rail' | 'system' | 'account'
  label?: { singular?: Localized; plural?: Localized; new?: Localized }
  icon?: string
  fields: Record<string, SerializedField>
  fieldLayout?: LayoutNode[]
  seoFields?: string[]
  editorOwned?: string[]
  workflow?: Workflow
  workflowLabels?: WorkflowLabels
  actions?: SerializedAction[]
}

export interface AdminCollection extends SerializedCollection {
  /** The verbs the caller can use on this collection; a missing verb means hide the control. */
  capabilities: CollectionCapabilities
  /** Present when a field grant hides fields of the collection's entries from the caller: `fields`, `fieldLayout` and every flag derived from a field leave them out, and the server refuses a save that names one, even with `null`. */
  partial?: true
  /** Present when a field grant hides the `updatedAt` of the collection's entries from the caller, also where it hides none of `fields`: no write that has to name the version it read can be sent. */
  versionHidden?: true
  /** Present when a field grant hides the workflow's status from the caller, so no form can say what the publication state does. */
  statusHidden?: true
  /** Present for a single collection whose editor loads it from `getAny`: `get` answers what visitors get, so a caller without `getAny` must not save what it answered. */
  editorRead?: true
  /** `true` where a read a visitor may use fills every empty translated field from the default language, otherwise the fields the data files fill. */
  publicFallback?: true | string[]
  /** The transitions of the collection's workflow in the order the editor offers them; absent without the `workflow` feature. */
  transitions?: AdminTransition[]
  /** Reads the state, the options and the schedules of one document; absent when the caller may not read them. */
  workflowStatus?: Capability
  /** Lists the transitions a document went through; absent when the caller may not read them. */
  workflowHistory?: Capability
  /** Present for a collection that keeps working copies: `fourEyes` is true when the person who saved into a copy cannot apply it. */
  workingCopy?: { fourEyes: boolean }
  /** The address field whose empty value names the start page, and the slug `site-default` serves at a locale's root; absent for a collection that has no start page. */
  startPage?: { field: string; slug: string }
  /** The route that starts each action on many entries as a job the server runs, by action (without a workflow `publish` and `unpublish`, then `delete` and, with a trash, `restore`); an action without one runs entry by entry. A transition names its own route in `transitions[].bulk`. Absent without the `bulk` feature, or when the caller may start none. */
  bulk?: Record<string, Capability>
}

export interface SerializedBlock {
  name: string
  label?: Localized
  description?: Localized
  slots?: string[]
  slotLabels?: Record<string, Localized>
  icon?: string
  image?: string
  imageFile?: string
  imageSizes?: ImageSize[]
  tags?: string[]
  source?: string
  fields: Record<string, SerializedField>
  fieldLayout?: LayoutNode[]
  /** `false` when the "Add block" picker does not offer the type; every other type has no such key. */
  offered?: false
}
