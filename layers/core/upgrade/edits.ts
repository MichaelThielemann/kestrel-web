import {
  arrayElements,
  findCalls,
  firstArgument,
  isArrayExpression,
  isAstNode,
  objectProperty,
  parseTs,
  span,
  stringValue,
  walk,
} from '@michaelthielemann/kestrel-upgrade/codemods'
import type { AstNode, Edit } from '@michaelthielemann/kestrel-upgrade/codemods'

export function unwrapTsWrapper(node: unknown): AstNode | undefined {
  let current = node
  for (;;) {
    if (!isAstNode(current)) return undefined
    if (
      current.type === 'TSAsExpression' ||
      current.type === 'TSSatisfiesExpression' ||
      current.type === 'TSNonNullExpression'
    ) {
      current = current.expression
      continue
    }
    return current
  }
}

interface ArrayLiteral {
  node: AstNode
  elements: AstNode[]
}

/** Locates the array literal initializing `export const <name> = [...]`, looking through `as const`/`satisfies` wrappers. */
export function namedExportArray(source: string, name: string): ArrayLiteral | undefined {
  const root = parseTs(source)
  let found: ArrayLiteral | undefined
  walk(root, (node) => {
    if (found !== undefined || node.type !== 'VariableDeclarator') return
    const id = node.id
    if (!isAstNode(id) || id.type !== 'Identifier' || id.name !== name) return
    const array = unwrapTsWrapper(node.init)
    if (array !== undefined && isArrayExpression(array)) found = { node: array, elements: arrayElements(array) }
  })
  return found
}

/**
 * Adds a string element to a named exported array literal (e.g. `export const features = [...] as const
 * satisfies readonly Feature[]`), keeping the existing quote style; `undefined` when the export, or its
 * array literal, cannot be found, or the value is already present.
 */
export function addStringToNamedExportArray(
  file: string,
  source: string,
  name: string,
  value: string,
): Edit | undefined {
  const array = namedExportArray(source, name)
  if (array === undefined) return undefined
  if (array.elements.some((el) => stringValue(el) === value)) return undefined
  const quote = array.elements.length > 0 && source[span(array.elements[0]!).start] === "'" ? "'" : '"'
  const literal = `${quote}${value}${quote}`
  const { start, end } = span(array.node)
  if (array.elements.length === 0) return { file, start: start + 1, end: end - 1, text: literal }
  const lastEnd = span(array.elements[array.elements.length - 1]!).end
  return { file, start: lastEnd, end: lastEnd, text: `, ${literal}` }
}

function objectProperties(node: AstNode): AstNode[] {
  return (Array.isArray(node.properties) ? node.properties : []).filter(isAstNode)
}

const COMMENT_OR_SPACE = /^(?:\s+|\/\*[\s\S]*?\*\/|\/\/[^\n]*)/
const SAME_LINE_TRAILER = /^[ \t]*(?:\/\*[^\n]*?\*\/[ \t]*)*(?:\/\/[^\n]*)?/

function commaAfter(source: string, from: number): number | undefined {
  let at = from
  for (;;) {
    if (source[at] === ',') return at + 1
    const skipped = COMMENT_OR_SPACE.exec(source.slice(at))
    if (skipped === null) return undefined
    at += skipped[0].length
  }
}

function propertyInsertion(
  source: string,
  node: AstNode,
  propertyTexts: readonly string[],
): { start: number; end: number; text: string } {
  const { start, end } = span(node)
  const insertAt = end - 1
  const inner = source.slice(start + 1, insertAt)
  const multiline = inner.includes('\n')
  const properties = objectProperties(node)
  const closeIndent = multiline ? source.slice(source.lastIndexOf('\n', insertAt - 1) + 1, insertAt) : ''
  const propertyIndent = /^[ \t]*$/.test(closeIndent) ? `${closeIndent}  ` : '  '
  if (properties.length === 0) {
    if (!multiline)
      return { start: insertAt, end: insertAt, text: `${inner.trim() === '' ? ' ' : ''}${propertyTexts.join(', ')} ` }
    const lines = propertyTexts.map((t) => `${propertyIndent}${t},`).join('\n')
    return { start: insertAt, end: insertAt, text: `${lines}\n${closeIndent}` }
  }
  const lastEnd = span(properties[properties.length - 1]!).end
  const commaEnd = commaAfter(source, lastEnd)
  const afterComma = commaEnd ?? lastEnd
  if (!multiline) {
    const text = commaEnd === undefined ? `, ${propertyTexts.join(', ')}` : ` ${propertyTexts.join(', ')}`
    return { start: afterComma, end: afterComma, text }
  }
  const lines = propertyTexts.map((t) => `${propertyIndent}${t},`).join('\n')
  const lineEnd = afterComma + (SAME_LINE_TRAILER.exec(source.slice(afterComma, insertAt))?.[0].length ?? 0)
  if (commaEnd === undefined)
    return { start: lastEnd, end: lineEnd, text: `,${source.slice(lastEnd, lineEnd)}\n${lines}` }
  return { start: lineEnd, end: lineEnd, text: `\n${lines}` }
}

/**
 * Finds a `{ use: "<use>", config: {...} }`-shaped object literal anywhere in the file (a module-list
 * entry, wherever the array holding it lives) and adds `propertyText` (e.g. `relayPipelines: []`) to its
 * `config` object, or adds `config: { <propertyText> }` when the entry has none. `undefined` when no such
 * entry, or a non-object `config`, is found.
 */
export function addModuleEntryConfigProperty(
  file: string,
  source: string,
  use: string,
  propertyKey: string,
  propertyText: string,
): Edit | undefined {
  const root = parseTs(source)
  let found: AstNode | undefined
  walk(root, (node) => {
    if (found !== undefined || node.type !== 'ObjectExpression') return
    const useValue = objectProperty(node, 'use')
    if (stringValue(useValue) === use) found = node
  })
  if (found === undefined) return undefined
  const config = objectProperty(found, 'config')
  if (config !== undefined && config.type !== 'ObjectExpression') return undefined
  if (config === undefined) {
    const insertion = propertyInsertion(source, found, [`config: { ${propertyText} }`])
    return { file, ...insertion }
  }
  if (objectProperty(config, propertyKey) !== undefined) return undefined
  const insertion = propertyInsertion(source, config, [propertyText])
  return { file, ...insertion }
}

/** A property to add to an object literal: its key, and its whole source text (`lanes: { … }`). */
export interface PropertyText {
  key: string
  text: string
}

function moduleEntry(root: AstNode, use: string): AstNode | undefined {
  let found: AstNode | undefined
  walk(root, (node) => {
    if (found !== undefined || node.type !== 'ObjectExpression') return
    if (stringValue(objectProperty(node, 'use')) === use) found = node
  })
  return found
}

/** Whether `source` holds a `{ use: "<use>", … }` object literal anywhere. */
export function hasModuleEntry(source: string, use: string): boolean {
  return moduleEntry(parseTs(source), use) !== undefined
}

/** The string value of `dependencies.render` on the `{ use: "<use>", config: { … } }` entry, when it is a literal. */
export function dependenciesRender(source: string, use: string): string | undefined {
  const entry = moduleEntry(parseTs(source), use)
  const config = entry === undefined ? undefined : objectProperty(entry, 'config')
  const dependencies =
    config === undefined || config.type !== 'ObjectExpression' ? undefined : objectProperty(config, 'dependencies')
  const render =
    dependencies === undefined || dependencies.type !== 'ObjectExpression'
      ? undefined
      : objectProperty(dependencies, 'render')
  return render === undefined ? undefined : stringValue(render)
}

function objectWith(
  file: string,
  source: string,
  node: AstNode,
  properties: readonly PropertyText[],
): Edit | undefined {
  const missing = properties.filter((p) => objectProperty(node, p.key) === undefined)
  if (missing.length === 0) return undefined
  const { start, end } = span(node)
  const insertion = propertyInsertion(
    source,
    node,
    missing.map((p) => p.text),
  )
  const text = source.slice(start, insertion.start) + insertion.text + source.slice(insertion.end, end)
  return { file, start, end, text }
}

/**
 * Adds every property of `properties` that the `config` object of the `{ use: "<use>", … }` entry lacks, as
 * one edit rewriting that whole object with its own properties kept byte for byte and the missing ones
 * appended; an entry without `config` gets one. Because the edit spans the whole object, a narrower edit of
 * another rule inside it (adding one of the same properties) is superseded instead of conflicting.
 * `undefined` when no such entry, or a non-object `config`, is found, or nothing is missing. `written` lists the
 * properties the edit adds: the ones the object does not name itself.
 */
export function setModuleEntryConfigProperties(
  file: string,
  source: string,
  use: string,
  properties: readonly PropertyText[],
): { edit: Edit; written: readonly PropertyText[] } | undefined {
  const entry = moduleEntry(parseTs(source), use)
  if (entry === undefined) return undefined
  const config = objectProperty(entry, 'config')
  if (config === undefined) {
    const inner = properties.map((p) => p.text).join(', ')
    const edit = objectWith(file, source, entry, [{ key: 'config', text: `config: { ${inner} }` }])
    return edit === undefined ? undefined : { edit, written: properties }
  }
  if (config.type !== 'ObjectExpression') return undefined
  const edit = objectWith(file, source, config, properties)
  return edit === undefined
    ? undefined
    : { edit, written: properties.filter((p) => objectProperty(config, p.key) === undefined) }
}

/**
 * Sets `dependencies.render` of the `{ use: "<use>", config: { … } }` entry to `render`: replaces an
 * existing `render` value, adds `render` to an existing `dependencies` object, or adds `dependenciesText`
 * (the whole `dependencies: { … }` property) to the entry's config. Adding rewrites the whole `config`
 * object, so a narrower insertion of another rule into the same object is superseded instead of writing
 * the key twice. `undefined` when no such entry is found, a `config` or `dependencies` is not an object
 * literal, or `render` already has that value.
 */
export function setDependenciesRender(
  file: string,
  source: string,
  use: string,
  render: string,
  dependenciesText: string,
): Edit | undefined {
  const entry = moduleEntry(parseTs(source), use)
  if (entry === undefined) return undefined
  const config = objectProperty(entry, 'config')
  if (config === undefined)
    return objectWith(file, source, entry, [{ key: 'config', text: `config: { ${dependenciesText} }` }])
  if (config.type !== 'ObjectExpression') return undefined
  const dependencies = objectProperty(config, 'dependencies')
  if (dependencies === undefined)
    return objectWith(file, source, config, [{ key: 'dependencies', text: dependenciesText }])
  if (dependencies.type !== 'ObjectExpression') return undefined
  const current = objectProperty(dependencies, 'render')
  if (current === undefined)
    return objectWith(file, source, dependencies, [{ key: 'render', text: `render: "${render}"` }])
  if (stringValue(current) === render) return undefined
  const { start, end } = span(current)
  return { file, start, end, text: `"${render}"` }
}

/**
 * Adds `maxAgeSeconds: <seconds>` to the `dependencies` object literal of the `{ use: "<use>", config: { … } }`
 * entry. `undefined` when no such entry is found, `config` or `dependencies` is not an object literal,
 * `dependencies` spreads another object (the key may come from there), or `maxAgeSeconds` is already set,
 * even to `null`.
 */
export function addDependenciesMaxAge(file: string, source: string, use: string, seconds: number): Edit | undefined {
  const entry = moduleEntry(parseTs(source), use)
  const config = entry === undefined ? undefined : objectProperty(entry, 'config')
  if (config === undefined || config.type !== 'ObjectExpression') return undefined
  const dependencies = objectProperty(config, 'dependencies')
  if (dependencies === undefined || dependencies.type !== 'ObjectExpression') return undefined
  if (objectProperties(dependencies).some((property) => property.type === 'SpreadElement')) return undefined
  return objectWith(file, source, dependencies, [{ key: 'maxAgeSeconds', text: `maxAgeSeconds: ${seconds}` }])
}

/**
 * Gives the only `presetModuleConfig({ … })` call in `source` an `overrides` entry for module `use` with
 * `propertyText` (e.g. `dependencies: { … }`): adds `overrides`, adds the module's key to it, or adds the
 * property to the module's existing entry. `undefined` when there is not exactly one such call with an
 * object literal argument, `overrides` or the module's entry is not an object literal, or the entry already
 * has `propertyKey`.
 */
export function setPresetModuleConfigOverride(
  file: string,
  source: string,
  use: string,
  propertyKey: string,
  propertyText: string,
): Edit | undefined {
  const calls = findCalls(parseTs(source), 'presetModuleConfig')
  const options = calls.length === 1 ? firstArgument(calls[0]!) : undefined
  if (options === undefined || options.type !== 'ObjectExpression') return undefined
  const moduleText = `"${use}": { ${propertyText} }`
  const overrides = objectProperty(options, 'overrides')
  if (overrides === undefined)
    return objectWith(file, source, options, [{ key: 'overrides', text: `overrides: { ${moduleText} }` }])
  if (overrides.type !== 'ObjectExpression') return undefined
  const entry = objectProperty(overrides, use)
  if (entry === undefined) return objectWith(file, source, overrides, [{ key: use, text: moduleText }])
  if (entry.type !== 'ObjectExpression') return undefined
  return objectWith(file, source, entry, [{ key: propertyKey, text: propertyText }])
}
