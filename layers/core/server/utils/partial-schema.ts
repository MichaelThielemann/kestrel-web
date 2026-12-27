import type { AdminSchema } from '../../app/types/api'
import type { AdminCollection, Condition, LayoutNode, LayoutRow, SerializedField } from '../../app/types/kestrel'
import { BODY_FIELD, LAYOUT_FIELD, SEO_FIELD, SLUG_FIELD, STATUS_FIELD } from '../../collections-ui/serialize'
import type { FieldAccess } from './field-access'

type Seen = (field: string) => boolean

const MEDIA_WRITTEN = ['filename', 'folder', 'provenance', 'alt', 'title', 'description']
const STATUS_ACTIONS: ReadonlySet<string> = new Set(['publish', 'unpublish'])

function conditionFields(condition: Condition): string[] {
  if ('field' in condition) return [condition.field]
  if ('not' in condition) return conditionFields(condition.not)
  return ('and' in condition ? condition.and : condition.or).flatMap(conditionFields)
}

function omit<T extends object, K extends keyof T>(value: T, ...keys: K[]): Omit<T, K> {
  const rest = { ...value }
  for (const key of keys) Reflect.deleteProperty(rest, key)
  return rest
}

function withoutUnseenParts(field: SerializedField, sees: Seen): SerializedField {
  const judged =
    field.condition === undefined || conditionFields(field.condition).every(sees) ? field : omit(field, 'condition')
  const { options } = judged
  const named = ['from', 'zoneField'].filter((key) => typeof options?.[key] === 'string' && !sees(options[key]))
  if (options === undefined || named.length === 0) return judged
  return { ...judged, options: Object.fromEntries(Object.entries(options).filter(([key]) => !named.includes(key))) }
}

function seenRow(row: LayoutRow, sees: Seen): LayoutRow[] {
  const kept = row.fields.flatMap((field, index) => (sees(field) ? [{ field, track: row.tracks[index] ?? 1 }] : []))
  return kept.length === 0
    ? []
    : [{ ...row, fields: kept.map(({ field }) => field), tracks: kept.map(({ track }) => track) }]
}

function seenLayout(nodes: readonly LayoutNode[], sees: Seen): LayoutNode[] {
  return nodes.flatMap((node): LayoutNode[] => {
    if (node.kind === 'row') return seenRow(node, sees)
    const rows = node.rows.flatMap((row) => seenRow(row, sees))
    return rows.length === 0 ? [] : [{ ...node, rows }]
  })
}

function seenCollection(stored: AdminCollection, sees: Seen): AdminCollection {
  const collection: AdminCollection = sees('updatedAt') ? stored : { ...stored, versionHidden: true }
  const all = Object.entries(collection.fields)
  const hidden = all.filter(([name]) => !sees(name))
  if (hidden.length === 0) return collection
  const fields = Object.fromEntries(
    all.filter(([name]) => sees(name)).map(([name, field]) => [name, withoutUnseenParts(field, sees)]),
  )
  const statusSeen = collection.workflow === undefined || sees(collection.workflow.field)
  const createRefused = hidden.some(([name, field]) => field.required || name === collection.startPage?.field)
  const bodySeen = collection.editor !== 'blocks' || sees(BODY_FIELD)
  const editorOwned = collection.editorOwned?.filter(sees) ?? []
  const bulk = statusSeen
    ? collection.bulk
    : Object.fromEntries(Object.entries(collection.bulk ?? {}).filter(([action]) => !STATUS_ACTIONS.has(action)))
  const seen: AdminCollection = {
    ...collection,
    partial: true,
    fields,
    hasSlug: collection.hasSlug && sees(SLUG_FIELD),
    seo: collection.seo && sees(SEO_FIELD),
    status: collection.status && sees(STATUS_FIELD),
    layoutField: collection.layoutField && sees(LAYOUT_FIELD),
    ...(bodySeen ? {} : { blocks: { enabled: false }, editor: 'fields' }),
    ...(collection.fieldLayout === undefined ? {} : { fieldLayout: seenLayout(collection.fieldLayout, sees) }),
    ...(collection.seoFields === undefined ? {} : { seoFields: collection.seoFields.filter(sees) }),
    capabilities: createRefused ? omit(collection.capabilities, 'create') : collection.capabilities,
  }
  return {
    ...omit(
      seen,
      'editorOwned',
      'bulk',
      ...(statusSeen
        ? []
        : (['workflow', 'workflowLabels', 'transitions', 'workflowStatus', 'workflowHistory'] as const)),
      ...(collection.startPage !== undefined && !sees(collection.startPage.field) ? (['startPage'] as const) : []),
    ),
    ...(statusSeen ? {} : { statusHidden: true as const }),
    ...(Array.isArray(collection.publicFallback) ? { publicFallback: collection.publicFallback.filter(sees) } : {}),
    ...(editorOwned.length === 0 ? {} : { editorOwned }),
    ...(bulk === undefined || Object.keys(bulk).length === 0 ? {} : { bulk }),
  }
}

function withoutUnseenLabels(
  collection: AdminCollection,
  seenFields: (name: string) => readonly string[] | undefined,
): AdminCollection {
  const fields = Object.entries(collection.fields).map(([name, field]): [string, SerializedField] => {
    const target = field.relation === undefined ? undefined : seenFields(field.relation.collection)
    if (field.relation?.labelField === undefined || target === undefined || target.includes(field.relation.labelField))
      return [name, field]
    return [name, { ...field, relation: omit(field.relation, 'labelField') }]
  })
  return { ...collection, fields: Object.fromEntries(fields) }
}

/**
 * The admin schema as an account with a field grant gets it: what `access` does not name is in no form, list or picker,
 * so the admin neither shows nor sends it, and a control whose request the server would always refuse is not offered.
 */
export function partialSchema(schema: AdminSchema, access: FieldAccess): AdminSchema {
  const seen = new Map(
    schema.collections.flatMap(({ name }) => {
      const fields = access(name)
      return fields === 'all' ? [] : [[name, fields] as const]
    }),
  )
  const collections = schema.collections.map((collection) => {
    const fields = seen.get(collection.name)
    return withoutUnseenLabels(
      fields === undefined ? collection : seenCollection(collection, (field) => fields.includes(field)),
      (name) => seen.get(name),
    )
  })
  const mediaFields = access('media')
  const userFields = access('users')
  const refused = [
    ...(mediaFields === 'all'
      ? []
      : [
          ...(MEDIA_WRITTEN.some((field) => mediaFields.includes(field)) ? [] : ['updateMedia']),
          ...(mediaFields.includes('framing') ? [] : ['setMediaFraming']),
        ]),
    ...(userFields === 'all'
      ? []
      : [
          ...(userFields.includes('username') ? [] : ['createUser']),
          ...(['username', 'roles'].some((field) => userFields.includes(field)) ? [] : ['updateUser']),
        ]),
  ]
  const movesHidden = mediaFields !== 'all' && !mediaFields.includes('folder')
  const mediaBulk =
    movesHidden && schema.mediaBulk !== undefined
      ? Object.fromEntries(Object.entries(schema.mediaBulk).filter(([action]) => action !== 'move'))
      : schema.mediaBulk
  return {
    ...omit(
      schema,
      'mediaBulk',
      ...(mediaFields !== 'all' && !mediaFields.includes('textOrigin') ? (['mediaTextOrigin'] as const) : []),
    ),
    collections,
    capabilities: Object.fromEntries(
      Object.entries(schema.capabilities).filter(([pipeline]) => !refused.includes(pipeline)),
    ),
    ...(mediaBulk === undefined || Object.keys(mediaBulk).length === 0 ? {} : { mediaBulk }),
    ...(mediaFields === 'all' ? {} : { mediaFields: [...mediaFields] }),
    ...(userFields === 'all' ? {} : { userFields: [...userFields] }),
  }
}
