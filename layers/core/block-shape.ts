import { HIDDEN_BLOCK_KEY, HIDDEN_BLOCK_SCHEMA } from '@michaelthielemann/kestrel-contracts/helpers/blocks'
import type { SerializedBlock, SerializedField } from './app/types/kestrel'
import { boundaryCast } from './app/utils/cast'
import { SAFE_LINK_URL_PATTERN } from './app/utils/link-url'
import { declaredSchema, orNull } from './declared-schema'
import { dateRangeSchema, type FieldTypes } from './field-types'

type Schema = Record<string, unknown>

const NODE_REF = { $ref: '#/$defs/node' }

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** The JSON Schema of a stored link value: its `type` and `label`, the one member its type stores, and an external `url` restricted to `SAFE_LINK_URL_PATTERN`. A link without a text of its own has none or `null`. */
export function linkValueSchema(): Schema {
  return {
    type: 'object',
    properties: {
      type: { type: 'string', enum: ['internal', 'external', 'email', 'tel'] },
      label: { type: ['string', 'null'] },
      url: { type: 'string', pattern: SAFE_LINK_URL_PATTERN, 'x-kestrel-address': 'url' },
      email: { type: 'string', 'x-kestrel-address': 'email' },
      tel: { type: 'string', 'x-kestrel-address': 'tel' },
      collection: { type: 'string' },
      id: { type: 'string' },
      hash: { type: 'string', 'x-kestrel-address': 'hash' },
    },
    required: ['type'],
    additionalProperties: false,
  }
}

/** The entries of the `fields` a repeater declares that are fields, by name. */
export function serializedFields(fields: unknown): Record<string, SerializedField> {
  if (!isObject(fields)) return {}
  return boundaryCast<Record<string, SerializedField>>(
    Object.fromEntries(Object.entries(fields).filter(([, field]) => isObject(field))),
    'json',
  )
}

/** The JSON Schema of an object that holds `properties` and no other member. */
export function closedObject(properties: Record<string, Schema>): Schema {
  return { type: 'object', properties, additionalProperties: false }
}

/** The JSON Schema of a block of the type `name`, with the schema of its props. */
export function blockNode(name: string, slots: readonly string[], props: Schema): Schema {
  return {
    ...closedObject({
      id: { type: 'string' },
      type: { const: name },
      props,
      slots: closedObject(Object.fromEntries(slots.map((slot) => [slot, { type: 'array', items: NODE_REF }]))),
      [HIDDEN_BLOCK_KEY]: { ...HIDDEN_BLOCK_SCHEMA },
    }),
    required: ['type'],
  }
}

/** The JSON Schema of a list of blocks, from the one of each type by its name. */
export function blockList(nodes: Readonly<Record<string, Schema>>): Schema {
  return {
    type: 'array',
    items: NODE_REF,
    $defs: { node: { oneOf: Object.keys(nodes).map((name) => ({ $ref: `#/$defs/${name}` })) }, ...nodes },
  }
}

function fieldShape(field: SerializedField, fieldTypes: FieldTypes): Schema {
  switch (field.type) {
    case 'link':
      return linkValueSchema()
    case 'dateRange':
      return dateRangeSchema()
    case 'repeater':
      return { type: 'array', items: fieldsShape(serializedFields(field.options?.fields), fieldTypes) }
    default: {
      const definition = Object.hasOwn(fieldTypes, field.type) ? fieldTypes[field.type] : undefined
      return definition === undefined ? {} : orNull(declaredSchema(definition))
    }
  }
}

const fieldsShape = (fields: Readonly<Record<string, SerializedField>>, fieldTypes: FieldTypes): Schema =>
  closedObject(Object.fromEntries(Object.entries(fields).map(([name, field]) => [name, fieldShape(field, fieldTypes)])))

/**
 * What `blockSchema()` says about the types, the members and the slots of blocks, without the bounds, the references and
 * the required fields: enough to tell what a stored list of blocks holds that the site no longer declares.
 */
export function blockShape(
  blocks: readonly Pick<SerializedBlock, 'name' | 'fields' | 'slots'>[],
  fieldTypes: FieldTypes,
): Schema {
  return blockList(
    Object.fromEntries(
      blocks.map(({ name, slots = [], fields }) => [name, blockNode(name, slots, fieldsShape(fields, fieldTypes))]),
    ),
  )
}
