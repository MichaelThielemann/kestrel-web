import { BODY_FIELD } from './collections-ui/serialize'

/** Where the schema of a collection's `body` comes from: the block schema the layer generates, or `schemas/<name>.body.json` of the project. */
export type BodySchemaSource = 'blocks' | 'own'

/** The parts of a content type that decide about the schema of its `body`. */
export interface BodyModel {
  kind?: unknown
  mount?: unknown
  fields: Readonly<Record<string, unknown>>
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Whether a field of the content model is stored as `json`. */
export function storesJson(field: unknown): boolean {
  if (typeof field === 'string') return field === 'json'
  return isRecord(field) && (field.type === undefined || field.type === 'json')
}

/** The `editor` of a `collectionsUi` entry. */
export function editorOf(ui: unknown): unknown {
  return isRecord(ui) ? ui.editor : undefined
}

/**
 * Whether the server checks the `body` of a collection against a schema: that of every multi collection, and that of a
 * single collection, the settings included, whose `collectionsUi` entry sets `editor: "blocks"`. The `body` of a single
 * collection without the block editor is a `json` field like any other.
 */
export function hasBodySchema(model: BodyModel, ui: unknown): boolean {
  if (!(BODY_FIELD in model.fields)) return false
  return model.kind !== 'single' || (editorOf(ui) === 'blocks' && storesJson(model.fields[BODY_FIELD]))
}

/** Whether `key`, such as `news.body` in the config of the validator, names a body the server checks against a schema (`hasBodySchema()`). */
export function isCheckedBody(
  key: string,
  types: Readonly<Record<string, BodyModel>>,
  collectionsUi: Readonly<Record<string, unknown>> | undefined,
): boolean {
  const name = key.slice(0, -(BODY_FIELD.length + 1))
  const model = key === `${name}.${BODY_FIELD}` && Object.hasOwn(types, name) ? types[name] : undefined
  return model !== undefined && hasBodySchema(model, collectionsUi?.[name])
}

/**
 * Which schema the `body` of a collection is checked against, `undefined` when there is none (`hasBodySchema()`): the
 * block schema for `pages`, and for a mounted or a single collection that brings none of its own (`ownSchema(name)`
 * answers whether it does), else the project's own.
 */
export function bodySchemaSourceOf(
  name: string,
  model: BodyModel,
  ui: unknown,
  ownSchema: (collection: string) => boolean,
): BodySchemaSource | undefined {
  if (!hasBodySchema(model, ui)) return undefined
  if (name === 'pages') return 'blocks'
  return (model.kind === 'single' || model.mount === true) && !ownSchema(name) ? 'blocks' : 'own'
}
