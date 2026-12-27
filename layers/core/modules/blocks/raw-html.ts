import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { parseExpression, parse as parseScript } from '@babel/parser'
import type { ParserPlugin } from '@babel/parser'
import { parse as parseSfc } from 'vue/compiler-sfc'
import { relativeSource } from './scan'

/** The folders of each layer whose components render what editors enter: blocks, layouts and collection views. */
export const RAW_HTML_DIRS = ['app/blocks', 'app/layouts', 'app/components/global'] as const

/** One place in a `.vue` file that hands a string to the DOM as HTML. */
export interface RawHtmlSink {
  form: string
  line: number
}

interface AstNode {
  type: string
  [key: string]: unknown
}

const ELEMENT = 1
const SIMPLE_EXPRESSION = 4
const DIRECTIVE = 7

function isAstNode(value: unknown): value is AstNode {
  return typeof value === 'object' && value !== null && 'type' in value && typeof value.type === 'string'
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function lineOf(loc: unknown): number {
  if (!isRecord(loc) || !isRecord(loc.start)) return 0
  return typeof loc.start.line === 'number' ? loc.start.line : 0
}

function templateSinks(node: unknown, out: RawHtmlSink[]): void {
  if (!isRecord(node)) return
  if (node.type === ELEMENT && Array.isArray(node.props)) {
    for (const prop of node.props) {
      if (!isRecord(prop) || prop.type !== DIRECTIVE) continue
      const rawName = typeof prop.rawName === 'string' ? prop.rawName : `v-${String(prop.name)}`
      if (prop.name === 'html') out.push({ form: 'v-html', line: lineOf(prop.loc) })
      const arg = prop.arg
      if (
        prop.name === 'bind' &&
        isRecord(arg) &&
        arg.type === SIMPLE_EXPRESSION &&
        arg.isStatic === true &&
        arg.content === 'innerHTML'
      )
        out.push({ form: rawName, line: lineOf(prop.loc) })
      if (prop.name === 'bind' && arg === undefined && bindsInnerHtmlObject(prop.exp))
        out.push({ form: 'innerHTML in a v-bind object', line: lineOf(prop.loc) })
    }
  }
  if (Array.isArray(node.children)) for (const child of node.children) templateSinks(child, out)
}

const HTML_PROPERTIES = new Set(['innerHTML', 'outerHTML'])
const VNODE_FACTORIES = new Set(['h', 'createVNode'])

function keyName(node: unknown): string | undefined {
  if (!isAstNode(node)) return undefined
  if (node.type === 'Identifier' || node.type === 'JSXIdentifier')
    return typeof node.name === 'string' ? node.name : undefined
  return node.type === 'StringLiteral' && typeof node.value === 'string' ? node.value : undefined
}

function memberName(node: unknown): string | undefined {
  if (!isAstNode(node) || (node.type !== 'MemberExpression' && node.type !== 'OptionalMemberExpression'))
    return undefined
  if (node.computed === true)
    return isAstNode(node.property) && node.property.type === 'StringLiteral' ? keyName(node.property) : undefined
  return keyName(node.property)
}

function calleeName(node: unknown): string | undefined {
  return isAstNode(node) && node.type === 'Identifier' ? keyName(node) : memberName(node)
}

function hasInnerHtmlKey(node: unknown): boolean {
  if (!isAstNode(node) || node.type !== 'ObjectExpression' || !Array.isArray(node.properties)) return false
  return node.properties.some(
    (property) =>
      isAstNode(property) &&
      property.type === 'ObjectProperty' &&
      property.computed !== true &&
      keyName(property.key) === 'innerHTML',
  )
}

function bindsInnerHtmlObject(exp: unknown): boolean {
  if (!isRecord(exp) || typeof exp.content !== 'string') return false
  try {
    return hasInnerHtmlKey(parseExpression(exp.content, { plugins: ['typescript'] }))
  } catch {
    return false
  }
}

function scriptSink(node: AstNode): string | undefined {
  if (node.type === 'AssignmentExpression') {
    const property = memberName(node.left)
    return property !== undefined && HTML_PROPERTIES.has(property) ? `${property} assignment` : undefined
  }
  if (node.type === 'CallExpression' || node.type === 'OptionalCallExpression') {
    const callee = calleeName(node.callee)
    if (callee === 'insertAdjacentHTML' && memberName(node.callee) !== undefined) return 'insertAdjacentHTML call'
    const props: unknown = Array.isArray(node.arguments) ? node.arguments[1] : undefined
    return callee !== undefined && VNODE_FACTORIES.has(callee) && hasInnerHtmlKey(props)
      ? `innerHTML in ${callee}()`
      : undefined
  }
  if (node.type === 'JSXAttribute') return keyName(node.name) === 'innerHTML' ? 'innerHTML JSX attribute' : undefined
  return undefined
}

function scriptSinks(node: unknown, firstLine: number, out: RawHtmlSink[]): void {
  if (Array.isArray(node)) {
    for (const child of node) scriptSinks(child, firstLine, out)
    return
  }
  if (!isAstNode(node)) return
  const form = scriptSink(node)
  if (form !== undefined) out.push({ form, line: firstLine + lineOf(node.loc) - 1 })
  for (const [key, value] of Object.entries(node)) {
    if (key !== 'loc' && typeof value === 'object') scriptSinks(value, firstLine, out)
  }
}

function scriptPlugins(lang: string | undefined): ParserPlugin[] {
  if (lang === 'tsx') return ['typescript', 'jsx']
  if (lang === 'jsx') return ['jsx']
  return ['typescript']
}

/**
 * Where a `.vue` file renders a string as HTML itself. In the template: `v-html`, a binding of `innerHTML`
 * (`:innerHTML`, `v-bind:innerHTML`, `.innerHTML`) and an `innerHTML` key in an object passed to `v-bind`. In a
 * `<script>` block (`lang="tsx"`/`"jsx"` included): an assignment to an element's `innerHTML` or `outerHTML`, a call
 * of `insertAdjacentHTML`, an `innerHTML` key in the props of `h()` or `createVNode()` and an `innerHTML` JSX
 * attribute. An `innerHTML` key in any other object, as `useHead` takes it, is no sink.
 */
export function rawHtmlSinks(source: string): RawHtmlSink[] {
  const { descriptor } = parseSfc(source)
  const sinks: RawHtmlSink[] = []
  templateSinks(descriptor.template?.ast, sinks)
  for (const block of [descriptor.script, descriptor.scriptSetup]) {
    if (!block) continue
    let program: unknown
    try {
      program = parseScript(block.content, { sourceType: 'module', plugins: scriptPlugins(block.lang) }).program
    } catch {
      continue
    }
    scriptSinks(program, block.loc.start.line, sinks)
  }
  return sinks.sort((a, b) => a.line - b.line)
}

type Lister = (dir: string) => string[]

const listRecursive: Lister = (dir) => readdirSync(dir, { recursive: true, encoding: 'utf8' })

function errnoCode(error: unknown): string | undefined {
  return error instanceof Error && 'code' in error && typeof error.code === 'string' ? error.code : undefined
}

/** Every `.vue` file under the {@link RAW_HTML_DIRS} of each layer root, subfolders included. */
export function rawHtmlFiles(layerRoots: readonly string[], list: Lister = listRecursive): string[] {
  const files: string[] = []
  for (const root of layerRoots) {
    for (const dir of RAW_HTML_DIRS) {
      const absolute = join(root, dir)
      let entries: string[]
      try {
        entries = list(absolute)
      } catch (error) {
        if (errnoCode(error) === 'ENOENT') continue
        throw error
      }
      for (const entry of entries) if (entry.endsWith('.vue')) files.push(join(absolute, entry))
    }
  }
  return files.sort()
}

/** The build error line for a file that renders HTML itself. */
export function rawHtmlProblem(file: string, rootDir: string, sinks: readonly RawHtmlSink[]): string {
  const places = sinks.map((sink) => `${sink.form} at line ${sink.line}`).join(', ')
  return `${relativeSource(rootDir, file)} renders HTML itself (${places}). The build cannot tell whether that HTML was sanitized, and markup an editor enters would run as script on the site and in the admin preview. Render HTML through <KestrelRichtext :html="…" />, which sanitizes it`
}

/** One build error line per file under the {@link RAW_HTML_DIRS} of each layer root that renders HTML itself. */
export function rawHtmlProblems(
  layerRoots: readonly string[],
  rootDir: string,
  read: (path: string) => string = (path) => readFileSync(path, 'utf8'),
  list?: Lister,
): string[] {
  return rawHtmlFiles(layerRoots, list).flatMap((file) => {
    const sinks = rawHtmlSinks(read(file))
    return sinks.length === 0 ? [] : [rawHtmlProblem(file, rootDir, sinks)]
  })
}

/**
 * Fails the build, naming every file and line, when a `.vue` file under the {@link RAW_HTML_DIRS} of a layer root
 * renders HTML itself. With `report` given, each problem goes there instead and nothing throws: `nuxt prepare` and
 * the dev server still have to generate the block schema the rest of the project reads.
 */
export function assertNoRawHtml(
  layerRoots: readonly string[],
  rootDir: string,
  report?: (problem: string) => void,
  read?: (path: string) => string,
  list?: Lister,
): void {
  const problems = rawHtmlProblems(layerRoots, rootDir, read, list)
  if (report !== undefined) {
    for (const problem of problems) report(problem)
    return
  }
  if (problems.length > 0) throw new Error(problems.join('\n'))
}
