import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { compile, compileString } from 'sass'
import { boundaryCast } from '#kestrel/cast'
import { parse } from 'vue/compiler-sfc'
import { describe, expect, it } from 'vitest'

const APP = fileURLToPath(new URL('../../', import.meta.url))
const ELEMENT = 1
const TEXT = 2
const INTERPOLATION = 5
const ATTRIBUTE = 6
const DIRECTIVE = 7

interface Node {
  type: number
  tag?: string
  name?: string
  value?: { content: string }
  content?: string | object
  arg?: { content?: string }
  exp?: { content?: string }
  props?: Node[]
  children?: Node[]
}

interface Source {
  name: string
  source: string
}

interface Rule {
  file: string
  selectors: string[]
  declarations: Map<string, string>
}

const kit = (name: string): boolean => name.startsWith('components/ui/') || name.startsWith('assets/scss/')

const sources: Source[] = readdirSync(APP, { recursive: true, encoding: 'utf8' })
  .map((name) => name.replaceAll('\\', '/'))
  .filter((name) => name.endsWith('.vue'))
  .map((name) => ({ name, source: readFileSync(join(APP, name), 'utf8') }))

const outsideKit = sources.filter((source) => !kit(source.name))

function elements(source: string): Node[] {
  const found: Node[] = []
  const visit = (node: Node): void => {
    if (node.type === ELEMENT) found.push(node)
    for (const child of node.children ?? []) visit(child)
  }
  const ast = parse(source).descriptor.template?.ast
  if (ast) visit(boundaryCast<Node>(ast, 'json'))
  return found
}

function hasAttribute(element: Node, attribute: string): boolean {
  return (element.props ?? []).some((prop) =>
    (prop.type === ATTRIBUTE && prop.name === attribute) || (prop.type === DIRECTIVE && prop.name === 'bind' && prop.arg?.content === attribute))
}

function setsTriggerClass(source: string): boolean {
  return elements(source).some((element) => element.tag === 'KestrelUiActionMenu' && (hasAttribute(element, 'trigger-class') || hasAttribute(element, 'triggerClass')))
}

function isWords(node: Node): boolean {
  if (node.type === INTERPOLATION) return true
  return node.type === TEXT && typeof node.content === 'string' && node.content.trim() !== ''
}

function spinnerWithWords(source: string): boolean {
  return elements(source).some((element) => {
    if (element.tag === 'KestrelUiButton') return false
    const children = element.children ?? []
    return children.some((child) => child.tag === 'KestrelUiSpinner') && children.some(isWords)
  })
}

const PLACEMENT = /^(margin(-.*)?|position|inset(-.*)?|top|right|bottom|left|z-index|align-self|justify-self|vertical-align|flex(-grow|-shrink|-basis)?|order|grid-(area|column|row)|max-(inline-size|width)|min-(inline-size|width)|overflow-wrap|pointer-events)$/
const BLOCK_PLACEMENT = /^(padding(-.*)?|justify-content|text-align|min-(block-size|height)|background)$/
const PLACED: Record<string, RegExp[]> = {
  KestrelUiBadge: [PLACEMENT],
  KestrelUiStatusDot: [PLACEMENT],
  KestrelUiLoadingText: [PLACEMENT, BLOCK_PLACEMENT],
}

interface Placed {
  name: string
  allowed: RegExp[]
}

function placedClasses(source: string): Placed[] {
  return elements(source).flatMap((element) => {
    const allowed = PLACED[element.tag ?? '']
    if (!allowed) return []
    return (element.props ?? [])
      .filter((prop) => prop.type === ATTRIBUTE && prop.name === 'class')
      .flatMap((prop) => (prop.value?.content ?? '').split(/\s+/).filter(Boolean))
      .map((name) => ({ name, allowed }))
  })
}

function rulesOf(file: string, css: string): Rule[] {
  return [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((rule) => ({
    file,
    selectors: (rule[1] ?? '').split(/,(?![^()]*\))/).map((selector) => selector.trim()),
    declarations: new Map((rule[2] ?? '').split(';').map((line) => line.split(/:(.*)/s).map((part) => part.trim())).filter((part) => part[0] && part[1]).map((part) => [part[0]!, part[1]!])),
  }))
}

function styleRules(source: Source): Rule[] {
  return [...source.source.matchAll(/<style([^>]*)>([\s\S]*?)<\/style>/g)].flatMap((block) => {
    const body = (block[2] ?? '').replace(/@import\s+['"][^'"]*['"];?/g, '')
    const css = /lang="scss"/.test(block[1] ?? '') ? compileString(body, { url: pathToFileURL(join(APP, source.name)) }).css : body
    return rulesOf(source.name, css)
  })
}

const globalRules = rulesOf('assets/scss', compile(fileURLToPath(new URL('./main.scss', import.meta.url))).css)
const outsideRules = [...outsideKit.flatMap(styleRules), ...globalRules.filter((rule) => !rule.selectors.some((selector) => selector.includes('.ui-')))]

const value = (rule: Rule, ...properties: string[]): string => properties.map((property) => rule.declarations.get(property) ?? '').find(Boolean) ?? ''

function drawsBadge(rule: Rule): boolean {
  return /--k-radius-(sm|full)/.test(value(rule, 'border-radius'))
    && (/^var\(--k-space-(4|6|8)\)$/.test(value(rule, 'padding-inline')) || /^0(px)? var\(--k-space-(4|6|8)\)$/.test(value(rule, 'padding')))
    && /--k-text-(xs|sm)/.test(value(rule, 'font-size'))
}

function drawsDot(rule: Rule): boolean {
  const size = /^(6px|8px|var\(--k-space-(6|8)\))$/
  return /--k-radius-full|50%/.test(value(rule, 'border-radius'))
    && size.test(value(rule, 'inline-size', 'width'))
    && size.test(value(rule, 'block-size', 'height'))
}

function subjectHas(selector: string, name: string): boolean {
  const plain = selector.replace(/:deep\(([^)]*)\)/g, '$1').replace(/:where\(([^)]*)\)$/, '$1')
  const subject = plain.split(/\s*[\s>+~]\s*/).at(-1) ?? ''
  return new RegExp(`\\.${name}(?![\\w-])`).test(subject)
}

function restyles(rules: Rule[], classes: Placed[]): string[] {
  return classes.flatMap(({ name, allowed }) => rules
    .filter((rule) => rule.selectors.some((selector) => subjectHas(selector, name)))
    .flatMap((rule) => [...rule.declarations.keys()]
      .filter((property) => !property.startsWith('--') && !allowed.some((pattern) => pattern.test(property)))
      .map((property) => `.${name} { ${property} }`)))
}

interface Exception {
  file: string
  reason: string
}

const TRIGGER_EXCEPTIONS: Exception[] = [
  { file: 'components/AdminBar.vue', reason: 'temporary: to be moved to the menu\'s own button' },
  { file: 'components/RecordHeaderActions.vue', reason: 'temporary: to be moved to the menu\'s own button' },
]

const BADGE_EXCEPTIONS: Exception[] = [
  { file: 'components/InsightsGraphPanel.vue', reason: 'an event name set as tinted code, without the mark every toned badge carries' },
]

const DOT_EXCEPTIONS: Exception[] = [
  { file: 'components/EditorStatus.vue', reason: 'temporary: to be moved to KestrelUiStatusDot' },
]

const PLACE_EXCEPTIONS: Exception[] = [
  { file: 'components/EditorStatus.vue', reason: 'temporary: the status pill is to be moved to a badge size' },
]

function offenders(found: string[], exceptions: Exception[]): string[] {
  return found.filter((file) => !exceptions.some((entry) => entry.file === file)).sort()
}

const withTriggerClass = outsideKit.filter((source) => setsTriggerClass(source.source)).map((source) => source.name)
const withBadge = [...new Set(outsideRules.filter(drawsBadge).map((rule) => rule.file))]
const withDot = [...new Set(outsideRules.filter(drawsDot).map((rule) => rule.file))]

describe('copies of kit parts in the admin', () => {
  it('leaves the button of a row menu to the menu', () => {
    expect(offenders(withTriggerClass, TRIGGER_EXCEPTIONS)).toEqual([])
  })

  it('writes a spinner beside its words as the loading text', () => {
    expect(outsideKit.filter((source) => spinnerWithWords(source.source)).map((source) => source.name)).toEqual([])
  })

  it('draws no badge by hand', () => {
    expect(offenders(withBadge, BADGE_EXCEPTIONS)).toEqual([])
  })

  it('draws no status dot by hand', () => {
    expect(offenders(withDot, DOT_EXCEPTIONS)).toEqual([])
  })

  it('only places a badge, dot or loading text from outside and never draws it anew', () => {
    const all = [...outsideKit.flatMap(styleRules), ...globalRules]
    const found = outsideKit.flatMap((source) => restyles(all, placedClasses(source.source)).map((rule) => ({ file: source.name, rule })))
    expect([...new Set(found.filter(({ file }) => !PLACE_EXCEPTIONS.some((entry) => entry.file === file)).map(({ file, rule }) => `${file} ${rule}`))]).toEqual([])
    for (const entry of PLACE_EXCEPTIONS) expect(found.map(({ file }) => file), entry.file).toContain(entry.file)
  })

  it('keeps an exception only where the copy is still there, with its reason', () => {
    for (const [entries, found] of [[TRIGGER_EXCEPTIONS, withTriggerClass], [BADGE_EXCEPTIONS, withBadge], [DOT_EXCEPTIONS, withDot]] as const) {
      for (const entry of entries) {
        expect(entry.reason.length, entry.file).toBeGreaterThan(20)
        expect(found, entry.file).toContain(entry.file)
      }
    }
  })

  it('recognises each kind of copy and lets the primitive be placed', () => {
    expect(setsTriggerClass('<template><KestrelUiActionMenu trigger-class="x" /></template>')).toBe(true)
    expect(setsTriggerClass('<template><KestrelUiActionMenu label="x" /></template>')).toBe(false)
    expect(spinnerWithWords('<template><p><KestrelUiSpinner />{{ a }}</p></template>')).toBe(true)
    expect(spinnerWithWords('<template><KestrelUiButton><KestrelUiSpinner />{{ a }}</KestrelUiButton></template>')).toBe(false)
    expect(spinnerWithWords('<template><span><KestrelUiSpinner /></span></template>')).toBe(false)
    const [badge] = rulesOf('a', '.a { border-radius: var(--k-radius-sm); padding: 0 var(--k-space-4); font-size: var(--k-text-sm) }')
    const [dot] = rulesOf('a', '.a { border-radius: var(--k-radius-full); width: 6px; height: 6px }')
    expect(drawsBadge(badge!)).toBe(true)
    expect(drawsDot(dot!)).toBe(true)
    const badgeClass = placedClasses('<template><KestrelUiBadge class="y">x</KestrelUiBadge></template>')
    expect(restyles(rulesOf('a', '.x .y { margin: 0; position: absolute }'), badgeClass)).toEqual([])
    expect(restyles(rulesOf('a', '.x .y { line-height: 1 } .y .z { color: red }'), badgeClass)).toEqual(['.y { line-height }'])
    expect(restyles(rulesOf('a', '.x :deep(.y) { min-block-size: 1rem }'), badgeClass)).toEqual(['.y { min-block-size }'])
    const blockClass = placedClasses('<template><KestrelUiLoadingText class="y">x</KestrelUiLoadingText></template>')
    expect(restyles(rulesOf('a', '.y { padding: 1rem; min-block-size: 1rem; color: red }'), blockClass)).toEqual(['.y { color }'])
  })

  it('scans the whole app', () => {
    expect(outsideKit.length).toBeGreaterThan(100)
    expect(outsideRules.length).toBeGreaterThan(500)
  })
})
