import type { LayoutNode, SerializedField, SerializedCollection } from '../app/types/kestrel'
import { fieldDefinitionOf, TIME_PRECISION_REMOVED, type CustomFieldTypes } from '../field-types'
import { duplicateLayoutFields, layoutFieldNames, layoutGaps, quoteNames } from '../field-layout'
import { MOUNTS_FIELD } from '../mount-path'
import { richtextOptionsProblem } from '../richtext-options'
import type { CollectionUi } from './index'
import { boundaryCast } from '../app/utils/cast'
import { resolveWorkflow, validateWorkflow } from './workflow'

/** Whether the preset routed and/or published a collection, as `#kestrel/pipelines` composed it; never derived from the collection's name or field shape here. */
export interface CollectionRouting {
  routed: boolean
  published: boolean
}

const NOT_ROUTED_OR_PUBLISHED: CollectionRouting = { routed: false, published: false }

export const SEO_FIELD = 'seo'
export const LAYOUT_FIELD = 'layout'
export const TITLE_FIELD = 'title'
export const STATUS_FIELD = 'status'
export const BODY_FIELD = 'body'
/** A block instance's alias by block id, editor-owned automatically wherever the preset derives it (see `presetModuleConfig`). */
export const BLOCK_ALIASES_FIELD = 'blockAliases'
export const SLUG_FIELD = 'slug'
export const STATUS_VALUES = ['draft', 'finished', 'published'] as const

export interface ContentField {
  type: string
  required?: boolean
  unique?: boolean
  localized?: boolean
  options?: string[]
  to?: string
}

export interface ContentType {
  kind: 'single' | 'multi'
  fields: Record<string, ContentField>
}

export type { CollectionUi }

const PLACEMENTS = ['rail', 'system', 'account'] as const

type FieldOverride = NonNullable<CollectionUi['fieldOverrides']>[string]

function mergeField(base: SerializedField, override: FieldOverride | undefined): SerializedField {
  if (!override) return base
  const { relation: overrideRelation, ...overrideRest } = override
  const merged: SerializedField = { ...base, ...overrideRest }
  if (base.options || override.options) merged.options = { ...base.options, ...override.options }
  if (base.relation) merged.relation = { ...base.relation, ...overrideRelation }
  return merged
}

function relationLabelField(
  collection: string,
  name: string,
  def: ContentType,
  contentTypes: Record<string, ContentType>,
  u: CollectionUi,
): string {
  const target = def.fields[name]?.to
  const targetType = target ? contentTypes[target] : undefined
  if (!targetType) {
    throw new Error(`collections: "${collection}" field "${name}" relation target "${target}" has no content type`)
  }
  const override = u.fieldOverrides?.[name]?.relation?.labelField
  const firstText = Object.entries(targetType.fields).find(([, f]) => f.type === 'text')?.[0]
  const labelField = override ?? firstText ?? 'title'
  if (!(labelField in targetType.fields)) {
    throw new Error(
      `collections: "${collection}" field "${name}" relation labelField "${labelField}" is missing on target type "${target}"`,
    )
  }
  return labelField
}

function enumChoices(
  collection: string,
  name: string,
  f: ContentField,
  u: CollectionUi,
): { value: string; label: unknown }[] {
  const overrideChoices = (
    u.fieldOverrides?.[name]?.options as { choices?: { value: string; label: unknown }[] } | undefined
  )?.choices
  if (!overrideChoices) return (f.options ?? []).map((value) => ({ value, label: value }))
  const modelValues = new Set(f.options ?? [])
  for (const choice of overrideChoices) {
    if (!modelValues.has(choice.value)) {
      throw new Error(
        `collections: "${collection}" field "${name}" fieldOverrides choices names value "${choice.value}" not in enum.options`,
      )
    }
  }
  return (f.options ?? []).map((value) => {
    const match = overrideChoices.find((c) => c.value === value)
    if (!match) {
      throw new Error(
        `collections: "${collection}" field "${name}" enum value "${value}" has no matching fieldOverrides choice`,
      )
    }
    return { value, label: match.label }
  })
}

function serializeField(
  collection: string,
  name: string,
  f: ContentField,
  def: ContentType,
  contentTypes: Record<string, ContentType>,
  u: CollectionUi,
  customType?: string,
): SerializedField {
  const stored = serializeStoredField(collection, name, f, def, contentTypes, u)
  return customType === undefined ? stored : { ...stored, type: customType, storageType: stored.type }
}

function serializeStoredField(
  collection: string,
  name: string,
  f: ContentField,
  def: ContentType,
  contentTypes: Record<string, ContentType>,
  u: CollectionUi,
): SerializedField {
  const base = { required: !!f.required, unique: !!f.unique, localized: !!f.localized, label: u.fieldLabels?.[name] }
  switch (f.type) {
    case 'enum':
      return { ...base, type: 'choice', options: { choices: enumChoices(collection, name, f, u), display: 'select' } }
    case 'ref':
      return f.to === 'media'
        ? { ...base, type: 'media', single: true, options: { accept: 'image' } }
        : {
            ...base,
            type: 'relation',
            single: true,
            relation: {
              collection: f.to ?? '',
              many: false,
              labelField: relationLabelField(collection, name, def, contentTypes, u),
            },
          }
    case 'date':
      return { ...base, type: 'datetime', options: { precision: 'datetime' } }
    default:
      return { ...base, type: f.type }
  }
}

function validateReservedFields(
  collection: string,
  def: ContentType,
  u: CollectionUi,
  routed: boolean,
  published: boolean,
): void {
  const fields = def.fields
  const needsPageFields = routed || published

  if (needsPageFields && !(TITLE_FIELD in fields)) {
    throw new Error(`collections: "${collection}" is routed or published and requires field "${TITLE_FIELD}"`)
  }
  if (needsPageFields && !(STATUS_FIELD in fields)) {
    throw new Error(`collections: "${collection}" is routed or published and requires field "${STATUS_FIELD}"`)
  }

  if (SLUG_FIELD in fields && fields[SLUG_FIELD].type !== 'slug') {
    throw new Error(`collections: "${collection}" field "${SLUG_FIELD}" must be type "slug"`)
  }
  if (TITLE_FIELD in fields && fields[TITLE_FIELD].type !== 'text') {
    throw new Error(`collections: "${collection}" field "${TITLE_FIELD}" must be type "text"`)
  }
  if (BODY_FIELD in fields && fields[BODY_FIELD].type !== 'json') {
    throw new Error(`collections: "${collection}" field "${BODY_FIELD}" must be type "json"`)
  }
  if (SEO_FIELD in fields && fields[SEO_FIELD].type !== 'json') {
    throw new Error(`collections: "${collection}" field "${SEO_FIELD}" must be type "json"`)
  }

  if (STATUS_FIELD in fields && fields[STATUS_FIELD].type !== 'enum') {
    throw new Error(`collections: "${collection}" field "${STATUS_FIELD}" must be type "enum"`)
  }

  if (u.workflow !== undefined) {
    validateWorkflow(collection, u.workflow, def)
    return
  }

  if (STATUS_FIELD in fields) {
    const options = fields[STATUS_FIELD].options ?? []
    for (const value of options) {
      if (!(STATUS_VALUES as readonly string[]).includes(value)) {
        throw new Error(`collections: "${collection}" field "${STATUS_FIELD}" has invalid option "${value}"`)
      }
    }
    for (const value of STATUS_VALUES) {
      if (!options.includes(value)) {
        throw new Error(`collections: "${collection}" field "${STATUS_FIELD}" is missing option "${value}"`)
      }
    }
  }
}

function validateLayout(collection: string, known: Set<string>, nodes: LayoutNode[]): void {
  for (const node of nodes) {
    if (node.kind === 'row') {
      for (const field of node.fields) {
        if (!known.has(field))
          throw new Error(`collections: "${collection}" fieldLayout names unknown field "${field}"`)
      }
    } else {
      validateLayout(collection, known, node.rows)
    }
  }
}

function layoutMessages(
  collection: string,
  fields: Readonly<Record<string, Pick<SerializedField, 'type' | 'options'>>>,
  layout: LayoutNode[] | undefined,
  exempt: ReadonlySet<string>,
): string[] {
  const messages: string[] = []
  if (layout) {
    const twice = duplicateLayoutFields(layout)
    if (twice.length)
      messages.push(
        `collections: "${collection}" fieldLayout names ${quoteNames(twice)} more than once; the editor would render the field in every row that names it. Name each field once`,
      )
  }
  for (const gap of layoutGaps(fields, layout, exempt)) {
    const where = gap.repeater ? `the fieldLayout of repeater "${gap.repeater}"` : 'fieldLayout'
    const fix = gap.repeater
      ? "Add it to the repeater's layout"
      : 'Add it to fieldLayout, or list it in editorOwned if the editor handles it elsewhere'
    messages.push(
      `collections: "${collection}" ${where} does not name ${quoteNames(gap.fields)}. The editor shows only the fields a layout names, so a required one would block saving without a way to fill it. ${fix}`,
    )
  }
  return messages
}

function editorOwnedOf(def: ContentType, u: CollectionUi): string[] {
  const derivesAliases = (u.editor ?? 'fields') === 'blocks' && BLOCK_ALIASES_FIELD in def.fields
  return derivesAliases && !(u.editorOwned ?? []).includes(BLOCK_ALIASES_FIELD)
    ? [...(u.editorOwned ?? []), BLOCK_ALIASES_FIELD]
    : (u.editorOwned ?? [])
}

function layoutExempt(name: string, def: ContentType, u: CollectionUi): Set<string> {
  const workflow = resolveWorkflow(name, def, u)
  return new Set([
    ...editorOwnedOf(def, u),
    ...(u.seoFields ?? []),
    LAYOUT_FIELD,
    ...(workflow ? [workflow.field] : []),
    ...(name === 'settings' ? [MOUNTS_FIELD] : []),
  ])
}

/**
 * The `fieldLayout` problems of every collection with a UI entry: a declared field no layout names (repeater layouts
 * from `fieldOverrides` included) and a field a layout names twice. `editorOwned` (with the derived `blockAliases`),
 * `seoFields`, `layout`, the workflow field and, on `settings`, `mounts` need no row. The server refuses to boot with any.
 */
export function collectionLayoutProblems(
  contentTypes: Record<string, ContentType>,
  uiMap: Record<string, CollectionUi>,
): string[] {
  return Object.entries(uiMap).flatMap(([name, u]) => {
    const def = contentTypes[name]
    if (def === undefined || (u.fieldLayout === undefined && u.fieldOverrides === undefined)) return []
    const fields = Object.fromEntries(
      Object.entries(def.fields).map(([key, f]) => {
        const override = u.fieldOverrides?.[key]
        return [
          key,
          { type: override?.type ?? f.type, ...(override?.options === undefined ? {} : { options: override.options }) },
        ]
      }),
    )
    return layoutMessages(name, fields, u.fieldLayout, layoutExempt(name, def, u))
  })
}

function validateUiFields(collection: string, def: ContentType, u: CollectionUi): void {
  if (u.placement !== undefined && !(PLACEMENTS as readonly string[]).includes(u.placement)) {
    throw new Error(`collections: "${collection}" has invalid placement "${u.placement}"`)
  }
  if (def.kind === 'multi' && (u.placement === 'system' || u.placement === 'account')) {
    throw new Error(
      `collections: "${collection}" is kind "multi" and cannot use placement "${u.placement}" (must be "rail")`,
    )
  }
  const known = new Set(Object.keys(def.fields))
  for (const [source, names] of [
    ['fieldLabels', Object.keys(u.fieldLabels ?? {})],
    ['fieldOverrides', Object.keys(u.fieldOverrides ?? {})],
    ['editorOwned', u.editorOwned ?? []],
    ['seoFields', u.seoFields ?? []],
  ] as const) {
    for (const field of names) {
      if (!known.has(field)) throw new Error(`collections: "${collection}" ${source} names unknown field "${field}"`)
    }
  }
  if (u.fieldLayout) validateLayout(collection, known, u.fieldLayout)

  if (LAYOUT_FIELD in def.fields) {
    const layoutDef = def.fields[LAYOUT_FIELD]
    if (layoutDef.type !== 'text')
      throw new Error(`collections: "${collection}" field "${LAYOUT_FIELD}" must be type "text"`)
    if (layoutDef.localized)
      throw new Error(`collections: "${collection}" field "${LAYOUT_FIELD}" must not be localized`)
    if (u.fieldLayout) {
      const layoutFields = layoutFieldNames(u.fieldLayout)
      if (layoutFields.has(LAYOUT_FIELD))
        throw new Error(
          `collections: "${collection}" field "${LAYOUT_FIELD}" is editor-owned and must not appear in fieldLayout`,
        )
    }
    if (u.seoFields?.includes(LAYOUT_FIELD))
      throw new Error(
        `collections: "${collection}" field "${LAYOUT_FIELD}" is editor-owned and must not appear in seoFields`,
      )
  }

  if (u.seoFields?.length) {
    if (!known.has(SEO_FIELD)) throw new Error(`collections: "${collection}" seoFields requires field "${SEO_FIELD}"`)
    if (u.fieldLayout) {
      const layoutFields = layoutFieldNames(u.fieldLayout)
      for (const field of u.seoFields) {
        if (layoutFields.has(field))
          throw new Error(`collections: "${collection}" field "${field}" is in both fieldLayout and seoFields`)
      }
    }
  }

  for (const [field, override] of Object.entries(u.fieldOverrides ?? {})) {
    if ((override.options as { precision?: unknown } | undefined)?.precision === 'time') {
      throw new Error(`collections: "${collection}" field "${field}": ${TIME_PRECISION_REMOVED}`)
    }
    if (def.fields[field]?.type !== 'slug') continue
    const slugFrom = (override.options as { from?: string } | undefined)?.from
    if (slugFrom && !known.has(slugFrom)) {
      throw new Error(`collections: "${collection}" field "${field}" options.from names unknown field "${slugFrom}"`)
    }
  }
}

export function serializeCollection(
  name: string,
  def: ContentType,
  contentTypes: Record<string, ContentType>,
  uiMap: Record<string, CollectionUi>,
  routing: Readonly<Record<string, CollectionRouting>>,
  customTypes: CustomFieldTypes = {},
): SerializedCollection {
  const u = uiMap[name] ?? { label: UNDECLARED_LABELS[name] ?? { singular: name, plural: name }, icon: 'file-text' }
  const { routed, published } = routing[name] ?? NOT_ROUTED_OR_PUBLISHED
  validateReservedFields(name, def, u, routed, published)
  validateUiFields(name, def, u)
  const editor = u.editor ?? 'fields'
  const owned = editorOwnedOf(def, u)
  const seoFields = new Set(u.seoFields ?? [])
  const fields: Record<string, SerializedField> = {}
  for (const [key, f] of Object.entries(def.fields)) {
    const merged = mergeField(
      serializeField(name, key, f, def, contentTypes, u, customTypes[name]?.[key]),
      u.fieldOverrides?.[key],
    )
    const problem = merged.type === 'richtext' ? richtextOptionsProblem(merged.options) : undefined
    if (problem) throw new Error(`collections: "${name}" field "${key}" richtext ${problem}`)
    fields[key] = merged
  }
  const workflow = resolveWorkflow(name, def, u)
  return {
    name,
    mode: def.kind,
    translatable: Object.values(def.fields).some((f) => f.localized),
    routed,
    published,
    hasSlug: SLUG_FIELD in def.fields,
    seo: owned.includes(SEO_FIELD) && SEO_FIELD in def.fields,
    status: 'status' in def.fields,
    layoutField: LAYOUT_FIELD in def.fields && 'slug' in def.fields,
    blocks: { enabled: editor === 'blocks' },
    editor,
    nav: u.nav ?? true,
    placement: u.placement ?? 'rail',
    label: u.label,
    icon: u.icon,
    fields,
    fieldLayout:
      u.fieldLayout ??
      Object.keys(fields)
        .filter((k) => !owned.includes(k) && !seoFields.has(k) && k !== LAYOUT_FIELD)
        .map((k) => ({ kind: 'row', fields: [k], tracks: [1] })),
    seoFields: u.seoFields,
    editorOwned: owned.length ? owned : undefined,
    workflow,
    ...(u.workflowLabels === undefined ? {} : { workflowLabels: u.workflowLabels }),
    actions: [],
  }
}

const UNDECLARED_LABELS: Readonly<Record<string, CollectionUi['label']>> = {
  settings: { singular: { en: 'Settings', de: 'Einstellungen' }, plural: { en: 'Settings', de: 'Einstellungen' } },
  redirects: {
    singular: { en: 'Redirects', de: 'Weiterleitungen' },
    plural: { en: 'Redirects', de: 'Weiterleitungen' },
  },
}

function spelledOut(field: unknown): unknown {
  return field === 'ref' || field === 'enum' ? field : fieldDefinitionOf(field)
}

function withFieldObjects(contentTypes: Record<string, ContentType>): Record<string, ContentType> {
  return Object.fromEntries(
    Object.entries(contentTypes).map(([name, def]) => {
      const fields = Object.entries(def.fields).map(([field, written]) => [field, spelledOut(written)])
      return [name, { ...def, fields: boundaryCast<ContentType['fields']>(Object.fromEntries(fields), 'json') }]
    }),
  )
}

export function serializeCollections(
  written: Record<string, ContentType>,
  uiMap: Record<string, CollectionUi>,
  routing: Readonly<Record<string, CollectionRouting>>,
  customTypes: CustomFieldTypes = {},
): SerializedCollection[] {
  const contentTypes = withFieldObjects(written)
  for (const name of Object.keys(uiMap)) {
    if (!(name in contentTypes)) {
      throw new Error(`collections: "${name}" has a UI entry but no content type`)
    }
  }
  return Object.entries(contentTypes).map(([name, def]) =>
    serializeCollection(name, def, contentTypes, uiMap, routing, customTypes),
  )
}
