import { readFileSync } from 'node:fs'
import { relative } from 'node:path'
import { isSchemaNode, type SchemaNode } from '@michaelthielemann/kestrel-contracts/helpers/json-schema'
import type { Finding, SourceRule } from '@michaelthielemann/kestrel-upgrade/plugin'
import { describesList, protectedPlaces } from '../block-marks'
import { UnfollowedReferenceError, withPointers } from '../schema-pointers'
import { ownBodySchemas, projectBlockSchema } from './blockBodyData'
import { loadSharedCollectionsUi, loadSharedContentModel } from './load'
import { docsAnchor } from './ruleHelpers'
import { listed, modelTypes } from './storedColumns'

const RULE = 'preset/own-body-schema'
const LIST = {
  suggestion:
    'run kestrel upgrade data for the stored values the next save cleans or refuses; HTML a block has to keep as it is belongs in a prop of another type than richtext',
  severity: 'info',
  fix: { kind: 'none' },
} as const

function readSchema(file: string): SchemaNode {
  try {
    const schema: unknown = JSON.parse(readFileSync(file, 'utf8'))
    return isSchemaNode(schema) ? schema : {}
  } catch {
    return {}
  }
}

function unfollowedIn(schema: SchemaNode): UnfollowedReferenceError | undefined {
  try {
    withPointers(schema)
    return undefined
  } catch (err) {
    if (err instanceof UnfollowedReferenceError) return err
    throw err
  }
}

function stated(
  body: string,
  path: string,
  schema: SchemaNode,
  does: readonly string[],
): Pick<Finding, 'message' | 'suggestion' | 'severity' | 'fix'> {
  const unfollowed = unfollowedIn(schema)
  if (unfollowed !== undefined)
    return {
      message: `the server does not start with ${path}, the schema of ${body}: ${unfollowed.reason}`,
      suggestion: unfollowed.fix,
      severity: 'error',
      fix: { kind: 'manual' },
    }
  if (describesList(schema))
    return {
      message: `${body} is checked against ${path}; whatever that schema says about the blocks, the server ${does.join('; ')}`,
      ...LIST,
    }
  return {
    ...LIST,
    message: `${body} is checked against ${path}, which takes no list of blocks; the server protects nothing in it that the schema does not mark`,
    suggestion:
      'let the body be a list of blocks, or mark each place in the schema: format: "html" for rich text, x-kestrel-ref for a file or an entry, and a pattern that takes only safe addresses for a link',
  }
}

/**
 * Each body the project brings a schema of its own for, with the places in its blocks the server cleans, checks and
 * records whatever that schema says about them, or that it takes no list of blocks, which the server leaves to the marks
 * of the schema: one finding per schema, as information. A schema with a reference the server cannot follow is an error,
 * since it does not start with it. It is silent where the blocks hold nothing the server protects, or cannot be read,
 * which `blocks/condition` reports.
 */
export const ownBodySchemaRule: SourceRule = {
  id: RULE,
  since: '4.0.0',
  needs: 'source',
  async check({ root }) {
    const types = modelTypes(await loadSharedContentModel(root))
    const { texts, addresses, references } = protectedPlaces(await projectBlockSchema(root).catch(() => ({})))
    const does = [
      ...(texts.length === 0 ? [] : [`cleans the rich text at ${listed(texts)}`]),
      ...(addresses.length === 0 ? [] : [`refuses an unsafe link address at ${listed(addresses)}`]),
      ...(references.length === 0 ? [] : [`records the file or entry at ${listed(references)}`]),
    ]
    if (does.length === 0) return []
    return ownBodySchemas(root, types, await loadSharedCollectionsUi(root)).map(({ collection, file }): Finding => ({
      id: `${RULE}:${collection}`,
      rule: RULE,
      tier: 'source',
      where: { file },
      docs: docsAnchor('preset-own-body-schema'),
      ...stated(`"${collection}.body"`, relative(root, file), readSchema(file), does),
    }))
  },
}
