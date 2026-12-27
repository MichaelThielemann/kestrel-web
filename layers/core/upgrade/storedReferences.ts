import '../condition-engine'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { Persistence } from '@michaelthielemann/kestrel-contracts/persistence2'
import { FIELD_STORAGE } from '@michaelthielemann/kestrel-content-default/impl'
import type { Finding } from '@michaelthielemann/kestrel-upgrade/plugin'
import type { SerializedBlock } from '../app/types/kestrel'
import { referenceFields } from '../field-bounds'
import type { FieldTypes } from '../field-types'
import { blockReferences, heldReferences, type HeldReference, type ValuePath } from '../held-references'
import { blockBodyColumns } from './blockBodies'
import { projectBlocks } from './blockBodyData'
import { docsAnchor } from './ruleHelpers'
import { fieldColumns, located, modelTypes, storedValues } from './storedColumns'

/** The blocks and declared field types stored content is read with; `unread` is why a project's own could not be loaded. */
export interface ReferenceSources {
  blocks: ReadonlyMap<string, SerializedBlock>
  fieldTypes: FieldTypes
  unread?: string
}

/** A file or an entry that stored content refers to. */
export interface StoredReference {
  /** The field that holds it: `pages.cover`, `exhibits.panels (steps.files)` for one in a row, `pages.body (gallery.poster)` for one in a block, with the place inside the value of a declared type behind it. */
  key: string
  /** The document, with its language for a localized field. */
  where: string
  reference: HeldReference
  /** Whether the server checks the type of a file the field holds: it does where the reference index reads the field, in a `ref` field, a `json` field and a block. */
  checked: boolean
}

/** The blocks and declared field types of the project at `root`; without either, and with the reason, when they cannot be loaded. */
export async function referenceSources(root: string): Promise<ReferenceSources> {
  try {
    const { blocks, fieldTypes } = await projectBlocks(root)
    return { blocks: new Map(blocks.map((block) => [block.name, block])), fieldTypes }
  } catch (err) {
    return { blocks: new Map(), fieldTypes: {}, unread: err instanceof Error ? err.message : String(err) }
  }
}

const namesIn = (path: ValuePath): string => path.filter((part) => typeof part === 'string').join('.')

/** Every file and entry the stored content of a project refers to: in the fields of its collections, in the rows of their repeaters at any depth, and in the blocks of its page bodies, in every language. */
export async function* storedReferences(
  db: Persistence,
  root: string,
  model: unknown,
  collectionsUi: Record<string, unknown> | undefined,
  { blocks, fieldTypes }: ReferenceSources,
): AsyncGenerator<StoredReference> {
  for (const [key, { stored, indexed, field }] of Object.entries(
    referenceFields(modelTypes(model), collectionsUi, fieldTypes),
  )) {
    const [collection = '', name = ''] = key.split('.')
    for (const column of fieldColumns(model, collection, name)) {
      for await (const { id, value } of storedValues(db, column, FIELD_STORAGE[stored])) {
        for (const reference of heldReferences({ [name]: field }, { [name]: value }, fieldTypes)) {
          const inside = namesIn([...reference.path.slice(1), ...(reference.within ?? [])])
          yield {
            key: inside === '' ? key : `${key} (${inside})`,
            where: located(id, column.locale),
            reference,
            checked: indexed,
          }
        }
      }
    }
  }
  if (blocks.size === 0) return
  for (const { collection, column, locale } of blockBodyColumns(model, collectionsUi, (name) =>
    existsSync(join(root, 'schemas', `${name}.body.json`)),
  )) {
    for await (const { id, value } of storedValues(db, { collection, field: 'body', column, locale }, 'json')) {
      for (const reference of blockReferences(blocks, value, fieldTypes)) {
        yield {
          key: `${collection}.body (${reference.block}.${namesIn([...reference.prop, ...(reference.within ?? [])])})`,
          where: located(id, locale),
          reference,
          checked: true,
        }
      }
    }
  }
}

/** The warning that page bodies and fields of declared types were left out of `rule`; `left` says what was not done with them. */
export function notCheckedFinding(rule: string, left: string, reason: string): Finding {
  return {
    id: `${rule}:not-checked`,
    rule,
    severity: 'warning',
    tier: 'data',
    where: { path: 'pages.body' },
    message: `the files and entries in the stored page bodies and in fields of a declared type were not ${left}: ${reason}`,
    suggestion: 'fix the cause (app/blocks/*.vue or shared/field-types.ts) and run kestrel upgrade data again',
    fix: { kind: 'manual' },
    docs: docsAnchor('field-bounds-and-media-types'),
  }
}
