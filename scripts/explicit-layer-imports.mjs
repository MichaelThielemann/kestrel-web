import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { compileScript, compileTemplate, parse as parseSfc, registerTS } from 'vue/compiler-sfc'
import { importSpecifier, layerAutoImports, layerOf } from './layer-auto-imports.mjs'

const USAGE = `Usage: node scripts/explicit-layer-imports.mjs [--check] [--names a,b] [--root dir]

Adds the import statement for every composable, util and value that layers/admin and layers/public use through
Nuxt auto-import from a layer. Without --check it rewrites the files; with --check it only lists them and exits 1
when one is missing an import. Run "pnpm exec nuxt prepare playground" first. --names limits the run to the
given export names.`

registerTS(() => ts)

const LINE_LIMIT = 120
const SOURCE_FILE = /\.(ts|vue)$/
const SKIPPED_DIRECTORY = /(^|\/)(node_modules|__fixtures__|__lint_fixtures__|\.nuxt|\.output)(\/|$)/

const NAME_POSITIONS = new Set([
  ts.SyntaxKind.PropertyAccessExpression,
  ts.SyntaxKind.QualifiedName,
  ts.SyntaxKind.PropertyAssignment,
  ts.SyntaxKind.PropertySignature,
  ts.SyntaxKind.PropertyDeclaration,
  ts.SyntaxKind.MethodDeclaration,
  ts.SyntaxKind.MethodSignature,
  ts.SyntaxKind.GetAccessor,
  ts.SyntaxKind.SetAccessor,
  ts.SyntaxKind.EnumMember,
  ts.SyntaxKind.LabeledStatement,
  ts.SyntaxKind.BreakStatement,
  ts.SyntaxKind.ContinueStatement,
  ts.SyntaxKind.ExportSpecifier,
  ts.SyntaxKind.ImportSpecifier,
  ts.SyntaxKind.ImportClause,
  ts.SyntaxKind.NamespaceImport,
  ts.SyntaxKind.NamespaceExport,
  ts.SyntaxKind.TypeParameter,
  ts.SyntaxKind.TypePredicate,
  ts.SyntaxKind.NamedTupleMember,
  ts.SyntaxKind.ImportEqualsDeclaration,
  ts.SyntaxKind.InterfaceDeclaration,
  ts.SyntaxKind.TypeAliasDeclaration,
  ts.SyntaxKind.ImportType,
  ts.SyntaxKind.MetaProperty,
])

const DECLARATION_KINDS = new Set([
  ts.SyntaxKind.VariableDeclaration,
  ts.SyntaxKind.Parameter,
  ts.SyntaxKind.BindingElement,
  ts.SyntaxKind.FunctionDeclaration,
  ts.SyntaxKind.FunctionExpression,
  ts.SyntaxKind.ClassDeclaration,
  ts.SyntaxKind.ClassExpression,
  ts.SyntaxKind.EnumDeclaration,
  ts.SyntaxKind.ModuleDeclaration,
])

function isDeclarationName(node) {
  const { parent } = node
  if (DECLARATION_KINDS.has(parent.kind) && parent.name === node) return true
  return ts.isBindingElement(parent) && parent.propertyName === node
}

function referenceKind(node) {
  const { parent } = node
  if (isDeclarationName(node)) return undefined
  if (ts.isTypeReferenceNode(parent)) return undefined
  if (
    ts.isExpressionWithTypeArguments(parent) &&
    ts.isHeritageClause(parent.parent) &&
    parent.parent.token === ts.SyntaxKind.ImplementsKeyword
  )
    return undefined
  if (ts.isShorthandPropertyAssignment(parent)) return parent.name === node ? 'value' : undefined
  if (ts.isTypeQueryNode(parent)) return parent.exprName === node ? 'type' : undefined
  if (ts.isQualifiedName(parent)) return parent.left === node ? typeQueryKind(parent) : undefined
  if (ts.isPropertyAccessExpression(parent)) return parent.expression === node ? 'value' : undefined
  if (ts.isPropertyAssignment(parent) || ts.isPropertyDeclaration(parent) || ts.isMethodDeclaration(parent))
    return parent.name !== node ? 'value' : undefined
  if (NAME_POSITIONS.has(parent.kind)) return undefined
  return 'value'
}

function typeQueryKind(qualifiedName) {
  let current = qualifiedName
  while (ts.isQualifiedName(current.parent)) current = current.parent
  return ts.isTypeQueryNode(current.parent) ? 'type' : undefined
}

function collectBindingNames(name, into) {
  if (ts.isIdentifier(name)) into.add(name.text)
  else for (const element of name.elements) if (ts.isBindingElement(element)) collectBindingNames(element.name, into)
}

function scanScript(code) {
  const source = ts.createSourceFile('script.ts', code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const declared = new Set()
  const referenced = new Map()
  const visit = (node) => {
    if (ts.isImportClause(node) && node.name) declared.add(node.name.text)
    else if (ts.isNamespaceImport(node)) declared.add(node.name.text)
    else if (ts.isImportSpecifier(node)) declared.add(node.name.text)
    else if (DECLARATION_KINDS.has(node.kind) && node.name) collectBindingNames(node.name, declared)
    if (ts.isIdentifier(node) && node.parent) {
      const kind = referenceKind(node)
      if (kind !== undefined && referenced.get(node.text) !== 'value') referenced.set(node.text, kind)
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return { source, declared, referenced }
}

function templateReferences(descriptor, file, root) {
  let bindingMetadata
  if (descriptor.scriptSetup) {
    try {
      bindingMetadata = compileScript(descriptor, {
        id: 'explicit-layer-imports',
        fs: { fileExists: ts.sys.fileExists, readFile: ts.sys.readFile, realpath: ts.sys.realpath },
      }).bindings
    } catch {
      return undefined
    }
  }
  const { code } = compileTemplate({
    source: descriptor.template.content,
    filename: join(root, file),
    id: 'explicit-layer-imports',
    compilerOptions: { prefixIdentifiers: true, bindingMetadata },
  })
  return new Set([...code.matchAll(/\b_ctx\.([A-Za-z_$][\w$]*)/g)].map((match) => match[1]))
}

function styleOf(source, file) {
  const first = source.statements.find((statement) => ts.isImportDeclaration(statement))
  if (first) {
    return {
      quote: first.moduleSpecifier.getText(source).startsWith('"') ? '"' : "'",
      semicolon: first.getText(source).endsWith(';'),
    }
  }
  return defaultStyle(file)
}

function defaultStyle(file) {
  return layerOf(file) === 'core' ? { quote: '"', semicolon: true } : { quote: "'", semicolon: false }
}

function importText(specifier, names, style, typeOnly) {
  const end = style.semicolon ? ';' : ''
  const keyword = typeOnly ? 'import type' : 'import'
  const tail = `from ${style.quote}${specifier}${style.quote}${end}`
  const single = `${keyword} { ${names.join(', ')} } ${tail}`
  if (single.length <= LINE_LIMIT) return single
  return `${keyword} {\n${names.map((name) => `  ${name},`).join('\n')}\n} ${tail}`
}

function mergeableImport(source, specifier, typeOnly) {
  return source.statements.find(
    (statement) =>
      ts.isImportDeclaration(statement) &&
      statement.moduleSpecifier.text === specifier &&
      statement.importClause !== undefined &&
      statement.importClause.isTypeOnly === typeOnly &&
      !statement.importClause.name &&
      statement.importClause.namedBindings !== undefined &&
      ts.isNamedImports(statement.importClause.namedBindings),
  )
}

function addImports(code, additions, file) {
  const { source } = scanScript(code)
  const style = styleOf(source, file)
  const edits = []
  const fresh = []
  for (const [specifier, { values, types }] of additions) {
    for (const [names, typeOnly] of [
      [values, false],
      [types, true],
    ]) {
      if (names.length === 0) continue
      const existing = mergeableImport(source, specifier, typeOnly)
      if (existing) {
        const kept = existing.importClause.namedBindings.elements.map((element) => element.getText(source))
        const merged = [...kept, ...names.filter((name) => !kept.includes(name))]
        edits.push({
          start: existing.getStart(source),
          end: existing.getEnd(),
          text: importText(specifier, merged, style, typeOnly),
        })
      } else {
        fresh.push(importText(specifier, names, style, typeOnly))
      }
    }
  }
  if (fresh.length > 0) {
    const last = source.statements.filter((statement) => ts.isImportDeclaration(statement)).at(-1)
    if (last) edits.push({ start: last.getEnd(), end: last.getEnd(), text: `\n${fresh.join('\n')}` })
    else {
      const first = source.statements[0]
      const position = first ? first.getStart(source, true) : code.length
      edits.push({ start: position, end: position, text: `${fresh.join('\n')}\n${first ? '\n' : ''}` })
    }
  }
  return edits
    .sort((a, b) => b.start - a.start)
    .reduce((text, edit) => text.slice(0, edit.start) + edit.text + text.slice(edit.end), code)
}

function plan(file, missing, entries) {
  const additions = new Map()
  const blocked = []
  for (const [name, kind] of [...missing].sort(([a], [b]) => a.localeCompare(b))) {
    const specifier = importSpecifier(file, entries.get(name))
    if (specifier === undefined) {
      blocked.push(name)
      continue
    }
    const group = additions.get(specifier) ?? { values: [], types: [] }
    group[kind === 'type' ? 'types' : 'values'].push(name)
    additions.set(specifier, group)
  }
  return { additions, blocked }
}

function missingNames(referenced, declared, entries, file, names) {
  const own = file.replace(/\.[^.]+$/, '')
  return [...referenced].filter(([name]) => {
    const entry = entries.get(name)
    return entry !== undefined && !declared.has(name) && entry.path !== own && (names === undefined || names.has(name))
  })
}

function addedNames(additions) {
  return [...additions.values()].flatMap((group) => [...group.values, ...group.types])
}

/**
 * Result of processing one file: the new text when it changed, the added names, the names with no allowed import
 * path, and whether the template could not be analysed.
 */
export function processFile(file, text, entries, names, root) {
  if (file.endsWith('.ts')) {
    const { declared, referenced } = scanScript(text)
    const { additions, blocked } = plan(file, missingNames(referenced, declared, entries, file, names), entries)
    const added = addedNames(additions)
    return {
      text: added.length > 0 ? addImports(text, additions, file) : undefined,
      added,
      blocked,
      templateSkipped: false,
    }
  }
  const { descriptor } = parseSfc(text, { filename: file })
  const declared = new Set()
  const referenced = new Map()
  for (const block of [descriptor.script, descriptor.scriptSetup]) {
    if (block === null) continue
    const scanned = scanScript(block.content)
    for (const name of scanned.declared) declared.add(name)
    for (const [name, kind] of scanned.referenced) if (referenced.get(name) !== 'value') referenced.set(name, kind)
  }
  let templateSkipped = false
  if (descriptor.template && !descriptor.template.lang) {
    const used = templateReferences(descriptor, file, root)
    if (used === undefined) templateSkipped = true
    else for (const name of used) referenced.set(name, 'value')
  }
  const { additions, blocked } = plan(file, missingNames(referenced, declared, entries, file, names), entries)
  const added = addedNames(additions)
  if (added.length === 0) return { text: undefined, added, blocked, templateSkipped }
  const target = descriptor.scriptSetup ?? descriptor.script
  if (target) {
    const content = addImports(target.content, additions, file)
    return {
      text: text.slice(0, target.loc.start.offset) + content + text.slice(target.loc.end.offset),
      added,
      blocked,
      templateSkipped,
    }
  }
  const style = defaultStyle(file)
  const lines = [...additions].flatMap(([specifier, group]) => [
    ...(group.values.length > 0 ? [importText(specifier, group.values, style, false)] : []),
    ...(group.types.length > 0 ? [importText(specifier, group.types, style, true)] : []),
  ])
  return {
    text: `<script setup lang="ts">\n${lines.join('\n')}\n</script>\n\n${text}`,
    added,
    blocked,
    templateSkipped,
  }
}

function sourceFiles(root, directory) {
  return readdirSync(join(root, directory)).flatMap((entry) => {
    const path = `${directory}/${entry}`
    if (SKIPPED_DIRECTORY.test(path)) return []
    if (statSync(join(root, path)).isDirectory()) return sourceFiles(root, path)
    return SOURCE_FILE.test(entry) && !entry.endsWith('.d.ts') ? [path] : []
  })
}

function parseArguments(argv) {
  const options = { check: false, names: undefined, root: resolve(fileURLToPath(new URL('..', import.meta.url))) }
  for (let index = 0; index < argv.length; index++) {
    const argument = argv[index]
    if (argument === '--check') options.check = true
    else if (argument === '--names') options.names = new Set((argv[++index] ?? '').split(',').filter(Boolean))
    else if (argument === '--root') options.root = resolve(argv[++index] ?? '.')
    else throw new Error(`${USAGE}\n\nUnknown argument ${argument}`)
  }
  return options
}

function main() {
  const { check, names, root } = parseArguments(process.argv.slice(2))
  const entries = layerAutoImports(root)
  const changed = []
  const blockedFiles = []
  const skippedTemplates = []
  for (const layer of ['admin', 'public']) {
    for (const file of sourceFiles(root, `layers/${layer}/app`)) {
      const path = join(root, file)
      const result = processFile(file.split(sep).join('/'), readFileSync(path, 'utf8'), entries, names, root)
      if (result.templateSkipped) skippedTemplates.push(file)
      if (result.blocked.length > 0) blockedFiles.push(`${file}: ${result.blocked.join(', ')}`)
      if (result.text === undefined) continue
      changed.push(`${relative(root, path)}: ${result.added.join(', ')}`)
      if (!check) writeFileSync(path, result.text)
    }
  }
  for (const line of changed) console.log(line)
  for (const file of skippedTemplates) console.error(`template not analysed (script setup did not compile): ${file}`)
  for (const line of blockedFiles) console.error(`no import path allowed for ${line}`)
  console.log(`${check ? 'missing imports in' : 'added imports to'} ${changed.length} file(s)`)
  if (blockedFiles.length > 0 || skippedTemplates.length > 0 || (check && changed.length > 0)) process.exit(1)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main()
