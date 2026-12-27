import { existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { parse } from '@babel/parser'
import { parse as parseSfc } from 'vue/compiler-sfc'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import * as factories from '../../app/utils/field-factories'
import { KESTREL_FIELD } from '../../app/utils/field-factories'
import { layoutGaps, quoteNames } from '../../field-layout'
import { FieldOptionsError } from '../../field-options-error'
import { normalizeImageSize } from './image-sizes'
import { normalizeFieldImageSizes } from './field-sizes'
import { richtextOptionsProblem } from '../../richtext-options'
import { valueRuleProblems } from '../../value-rule-problems'
import { isLegacyMediaAccept, legacyMediaAcceptWarning, mediaAcceptProblem } from '../../app/utils/media-accept'
import type { LayoutNode, SerializedBlock, SerializedField } from '../../app/types/kestrel'

const FACTORIES: Record<string, unknown> = Object.fromEntries(
  Object.entries(factories).filter(([, value]) => typeof value === 'function'),
)
const FACTORY_FUNCTIONS = new Set(Object.values(FACTORIES))

export const SIBLING_IMAGE_EXTENSIONS = ['webp', 'jpg', 'jpeg', 'png']

const TAG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/

function normalizeTags(raw: unknown, where: string): string[] {
  if (!Array.isArray(raw)) throw new Error(`${where}: defineBlock's "tags" must be a literal array of strings`)
  return raw.map((tag) => {
    if (typeof tag !== 'string' || !TAG_RE.test(tag)) {
      throw new Error(`${where}: defineBlock tag "${String(tag)}" must match ^[a-z0-9]+(-[a-z0-9]+)*$`)
    }
    return tag
  })
}

function validateFieldLayout(nodes: LayoutNode[], known: Set<string>, seen: Set<string>, where: string): void {
  for (const node of nodes) {
    if (node.kind === 'row') {
      if (node.tracks && node.tracks.length !== node.fields.length) {
        throw new Error(`${where}: defineBlock's fieldLayout row "tracks" length must match "fields" length`)
      }
      for (const fieldName of node.fields) {
        if (!known.has(fieldName))
          throw new Error(`${where}: defineBlock's fieldLayout names unknown field "${fieldName}"`)
        if (seen.has(fieldName))
          throw new Error(`${where}: defineBlock's fieldLayout names field "${fieldName}" more than once`)
        seen.add(fieldName)
      }
    } else {
      validateFieldLayout(node.rows, known, seen, where)
    }
  }
}

function normalizeFieldLayout(raw: unknown, known: Set<string>, where: string): LayoutNode[] {
  if (!Array.isArray(raw))
    throw new Error(`${where}: defineBlock's "fieldLayout" must be a literal array of layout nodes`)
  const nodes = boundaryCast<LayoutNode[]>(raw, 'json')
  validateFieldLayout(nodes, known, new Set(), where)
  return nodes
}

function checkRichtextOptions(fields: Record<string, SerializedField>, where: string): void {
  for (const [key, field] of Object.entries(fields)) {
    const problem = field.type === 'richtext' ? richtextOptionsProblem(field.options) : undefined
    if (problem) throw new Error(`${where}: richtext field "${key}": ${problem}`)
    const nested =
      field.type === 'repeater'
        ? boundaryCast<{ fields?: Record<string, SerializedField> } | undefined>(field.options, 'json')?.fields
        : undefined
    if (nested) checkRichtextOptions(nested, where)
  }
}

function checkValueRules(fields: Record<string, SerializedField>, where: string): void {
  for (const [key, field] of Object.entries(fields)) {
    const problem = valueRuleProblems(field.type, field.options, key)[0]
    if (problem) throw new Error(`${where}: field "${problem.path}": ${problem.cause}; ${problem.hint}`)
  }
}

function checkMediaAccept(
  fields: Record<string, SerializedField>,
  where: string,
  onWarning: ((message: string) => void) | undefined,
): void {
  for (const [key, field] of Object.entries(fields)) {
    const accept =
      field.type === 'media' ? boundaryCast<{ accept?: unknown } | undefined>(field.options, 'json')?.accept : undefined
    const problem = mediaAcceptProblem(accept)
    if (problem) throw new Error(`${where}: media field "${key}": ${problem}`)
    if (isLegacyMediaAccept(accept)) onWarning?.(legacyMediaAcceptWarning(`${where}: media field "${key}"`, accept))
    const nested =
      field.type === 'repeater'
        ? boundaryCast<{ fields?: Record<string, SerializedField> } | undefined>(field.options, 'json')?.fields
        : undefined
    if (nested) checkMediaAccept(nested, where, onWarning)
  }
}

function layoutGapMessage(fileBase: string, repeater: string, names: string[]): string {
  const where = repeater ? `the fieldLayout of repeater "${repeater}"` : 'fieldLayout'
  return `${fileBase}: ${where} does not name ${quoteNames(names)}. The editor shows only the fields a layout names, so ${names.length === 1 ? 'this field would be' : 'these fields would be'} hidden, and a required one would block saving. Add ${names.length === 1 ? 'it' : 'them'} to the layout`
}

export function blockNameFromFile(fileBase: string): string {
  return fileBase
    .replace(/\.vue$/, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/(?<![A-Z])([A-Z]+)([A-Z][a-z])/g, '$1-$2')
    .toLowerCase()
}

interface ScriptSetup {
  content: string
  line: number
  column: number
}

function scriptSetup(sfc: string, where: string): ScriptSetup {
  const { descriptor, errors } = parseSfc(sfc, { filename: where })
  const [problem] = errors
  if (problem) {
    const position = 'loc' in problem && problem.loc ? ` (${problem.loc.start.line}:${problem.loc.start.column})` : ''
    throw new Error(`${where}: ${problem.message}${position}`)
  }
  const block = descriptor.scriptSetup
  if (!block) throw new Error(`${where}: a block SFC must have a <script setup> block`)
  return { content: block.content, line: block.loc.start.line, column: block.loc.start.column - 1 }
}

interface Node {
  type: string
  start: number
  end: number
  [key: string]: unknown
}

type Wrapped = Record<string, unknown> | undefined

export const WRAPPERS = new Set([
  'TSAsExpression',
  'TSSatisfiesExpression',
  'TSNonNullExpression',
  'ParenthesizedExpression',
])

export function unwrap(node: unknown): Wrapped {
  let current = boundaryCast<Wrapped>(node, 'ast')
  while (current && typeof current.type === 'string' && WRAPPERS.has(current.type))
    current = boundaryCast<Wrapped>(current.expression, 'ast')
  return current
}

function macroInCall(call: unknown, macro: string): { arg?: Node; hasTypeParam: boolean } | undefined {
  const node = unwrap(call)
  if (node?.type !== 'CallExpression') return undefined
  const callee = boundaryCast<Wrapped>(node.callee, 'ast')
  const args = boundaryCast<Node[]>(node.arguments, 'ast')
  if (callee?.type === 'Identifier' && callee.name === macro) {
    return { arg: args[0], hasTypeParam: !!(node.typeParameters || node.typeArguments) }
  }
  if (callee?.type === 'Identifier' && callee.name === 'withDefaults') {
    for (const argument of args) {
      const hit = macroInCall(argument, macro)
      if (hit) return hit
    }
  }
  return undefined
}

function macroCall(ast: ReturnType<typeof parse>, macro: string): { arg?: Node; hasTypeParam: boolean } | undefined {
  for (const raw of boundaryCast<Array<Record<string, unknown>>>(ast.program.body, 'ast')) {
    const statement =
      raw.type === 'ExportNamedDeclaration' && raw.declaration
        ? boundaryCast<Record<string, unknown>>(raw.declaration, 'ast')
        : raw
    if (statement.type === 'ExpressionStatement') {
      const hit = macroInCall(statement.expression, macro)
      if (hit) return hit
    } else if (statement.type === 'VariableDeclaration') {
      for (const declarator of boundaryCast<Array<Record<string, unknown>>>(statement.declarations, 'ast') ?? []) {
        const hit = macroInCall(declarator.init, macro)
        if (hit) return hit
      }
    }
  }
  return undefined
}

function evaluated(source: string, scope: Record<string, unknown>): unknown {
  const names = Object.keys(scope)
  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- new Function's return has no callable signature; this is the one place that gives the dynamically-built function a shape so it can be invoked
  const build = new Function(...names, `return (${source})`) as (...args: unknown[]) => unknown
  return build(...names.map((name) => scope[name]))
}

function refusedProperty(source: string, node: Node, scope: Record<string, unknown>): string | undefined {
  for (const property of boundaryCast<Node[] | undefined>(node.properties, 'ast') ?? []) {
    const key = boundaryCast<{ name?: string; value?: string } | undefined>(property.key, 'ast')
    try {
      evaluated(`{${source.slice(property.start, property.end)}}`, scope)
    } catch (error) {
      if (error instanceof FieldOptionsError) return key?.name ?? key?.value
    }
  }
  return undefined
}

export function evalObject(
  source: string,
  node: Node,
  scope: Record<string, unknown>,
  where: string,
): Record<string, unknown> {
  try {
    const value = evaluated(source.slice(node.start, node.end), scope)
    if (!value || typeof value !== 'object') throw new Error('expected an object literal')
    return boundaryCast<Record<string, unknown>>(value, 'json')
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause)
    if (cause instanceof FieldOptionsError) {
      const name = refusedProperty(source, node, scope)
      throw new Error(`${where}: ${name === undefined ? '' : `prop "${name}": `}${message}`, { cause })
    }
    throw new Error(
      `${where}: could not evaluate the block declaration. Field and block arguments must be self-contained literals plus field-factory calls (no imported constants, computed values or type arguments). Cause: ${message}`,
      { cause },
    )
  }
}

function detectImage(
  fileBase: string,
  sfcPath: string,
  imagesDir: string | undefined,
  exists: (path: string) => boolean,
): string | undefined {
  const base = fileBase.replace(/\.vue$/, '')
  const dir = imagesDir ?? dirname(sfcPath)
  for (const extension of SIBLING_IMAGE_EXTENSIONS) {
    const candidate = resolve(dir, `${base}.${extension}`)
    if (exists(candidate)) return candidate
  }
  return undefined
}

export function extractBlockDef(
  sfcSource: string,
  fileBase: string,
  sfcPath: string = fileBase,
  exists: (path: string) => boolean = existsSync,
  imagesDir?: string,
  sourcePath?: string,
  onWarning?: (message: string) => void,
  onLayoutGap?: (message: string) => void,
): SerializedBlock {
  const name = blockNameFromFile(fileBase)
  const { content: source, line, column } = scriptSetup(sfcSource, fileBase)

  let ast: ReturnType<typeof parse>
  try {
    ast = parse(source, {
      sourceType: 'module',
      plugins: ['typescript'],
      startIndex: 0,
      startLine: line,
      startColumn: column,
    })
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause)
    throw new Error(`${fileBase}: could not parse <script setup> — ${message}`, { cause })
  }

  const propsMacro = macroCall(ast, 'defineProps')
  if (propsMacro && !propsMacro.arg) {
    throw new Error(
      `${fileBase}: use the runtime form defineProps({ … }) with field factories — defineProps<T>() carries no schema`,
    )
  }
  const props = propsMacro?.arg ? evalObject(source, propsMacro.arg, FACTORIES, fileBase) : {}

  const blockMacro = macroCall(ast, 'defineBlock')
  const meta = blockMacro?.arg ? evalObject(source, blockMacro.arg, {}, fileBase) : {}

  const fields: Record<string, SerializedField> = {}
  for (const [key, value] of Object.entries(props)) {
    const carried =
      value && typeof value === 'object'
        ? boundaryCast<Record<symbol, unknown>>(value, 'json')[KESTREL_FIELD]
        : undefined
    if (carried === undefined) {
      if (typeof value === 'function' && FACTORY_FUNCTIONS.has(value)) {
        throw new Error(
          `${fileBase}: prop "${key}" is a field factory that was not called — write ${(value as { name?: string }).name ?? 'xField'}({ … })`,
        )
      }
      continue
    }
    const definition = boundaryCast<SerializedField>(carried, 'json')
    if (typeof definition.default === 'function') {
      throw new Error(
        `${fileBase}: prop "${key}" has a function \`default\` — block field defaults must be JSON-serializable literals`,
      )
    }
    fields[key] = definition
  }

  checkRichtextOptions(fields, fileBase)
  checkValueRules(fields, fileBase)
  checkMediaAccept(fields, fileBase, onWarning)
  normalizeFieldImageSizes(fields, fileBase)

  const block: SerializedBlock = { name, fields }
  if (sourcePath !== undefined) block.source = sourcePath
  if (meta.label !== undefined) block.label = boundaryCast<SerializedBlock['label']>(meta.label, 'json')
  if (meta.description !== undefined)
    block.description = boundaryCast<SerializedBlock['description']>(meta.description, 'json')
  if (Array.isArray(meta.slots) && meta.slots.length) block.slots = boundaryCast<string[]>(meta.slots, 'json')
  if (meta.slotLabels !== undefined) {
    if (meta.slotLabels === null || typeof meta.slotLabels !== 'object' || Array.isArray(meta.slotLabels)) {
      throw new Error(`${fileBase}: defineBlock's "slotLabels" must be a literal object of slot names to labels`)
    }
    const labels = boundaryCast<NonNullable<SerializedBlock['slotLabels']>>(meta.slotLabels, 'json')
    const declared = block.slots ?? []
    const unknown = Object.keys(labels).filter((slot) => !declared.includes(slot))
    if (unknown.length) {
      throw new Error(
        `${fileBase}: defineBlock's slotLabels names ${quoteNames(unknown)}, which ${unknown.length === 1 ? 'is' : 'are'} not in slots (${declared.join(', ')})`,
      )
    }
    if (Object.keys(labels).length) block.slotLabels = labels
  }
  if (typeof meta.icon === 'string') block.icon = meta.icon
  if (typeof meta.image === 'string') {
    if (meta.image.startsWith('./') || meta.image.startsWith('../')) {
      block.imageFile = resolve(dirname(sfcPath), meta.image)
    } else {
      block.image = meta.image
    }
  } else {
    const detected = detectImage(fileBase, sfcPath, imagesDir, exists)
    if (detected) block.imageFile = detected
  }
  if (Array.isArray(meta.imageSizes) && meta.imageSizes.length) {
    block.imageSizes = (meta.imageSizes as unknown[]).map((raw) => normalizeImageSize(raw, fileBase))
  }
  if (meta.tags !== undefined) {
    const tags = normalizeTags(meta.tags, fileBase)
    if (tags.length) block.tags = tags
  }
  if (meta.fieldLayout !== undefined) {
    block.fieldLayout = normalizeFieldLayout(meta.fieldLayout, new Set(Object.keys(fields)), fileBase)
  }
  if (meta.offered !== undefined && typeof meta.offered !== 'boolean')
    throw new Error(`${fileBase}: defineBlock's "offered" must be true or false`)
  if (meta.offered === false) block.offered = false
  const gaps = layoutGaps(fields, block.fieldLayout)
  if (gaps.length) {
    const message = gaps.map((gap) => layoutGapMessage(fileBase, gap.repeater, gap.fields)).join('\n')
    if (onLayoutGap === undefined) throw new Error(message)
    onLayoutGap(message)
  }
  if (onWarning) {
    const propNames = Array.isArray(props)
      ? Object.values(props).filter((entry): entry is string => typeof entry === 'string')
      : Object.keys(props)
    if (propNames.length > 0 && Object.keys(fields).length === 0) {
      const single = propNames.length === 1
      onWarning(
        `${fileBase}: ${single ? 'prop' : 'props'} ${quoteNames(propNames)} ${single ? 'carries' : 'carry'} no field factory — the block has no editable fields. Give each prop editors should fill a field factory such as \`textField()\`.`,
      )
    }
  }
  return block
}
