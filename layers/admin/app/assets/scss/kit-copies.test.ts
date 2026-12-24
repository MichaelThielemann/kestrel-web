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

const TEXT_TAGS = ['span', 'strong', 'em', 'p']

function isWords(node: Node): boolean {
  if (node.type === INTERPOLATION) return true
  if (node.type === ELEMENT) return TEXT_TAGS.includes(node.tag ?? '') && (node.children ?? []).some(isWords)
  return node.type === TEXT && typeof node.content === 'string' && node.content.trim() !== ''
}

function spinnerWithWords(source: string): boolean {
  return elements(source).some((element) => {
    if (element.tag === 'KestrelUiButton') return false
    const children = element.children ?? []
    return children.some((child) => child.tag === 'KestrelUiSpinner') && children.some(isWords)
  })
}

function attribute(element: Node, name: string): string {
  return (element.props ?? []).flatMap((prop) => {
    if (prop.type === ATTRIBUTE && prop.name === name) return [prop.value?.content ?? '']
    if (prop.type === DIRECTIVE && prop.arg?.content === name) return [prop.exp?.content ?? '']
    return []
  }).join(' ')
}

function words(element: Node): string {
  return (element.children ?? []).filter((child) => child.type === INTERPOLATION)
    .map((child) => (typeof child.content === 'object' ? String(Reflect.get(child.content, 'content') ?? '') : '')).join(' ')
}

function dismissesByHand(source: string): boolean {
  return elements(source).some((element) => element.tag === 'KestrelUiButton' && attribute(element, 'icon') === 'x' && /dismiss/i.test(attribute(element, 'aria-label')))
}

function cancelsByHand(source: string): boolean {
  return elements(source)
    .filter((element) => element.tag === 'template' && (element.props ?? []).some((prop) => prop.type === DIRECTIVE && prop.name === 'slot' && prop.arg?.content === 'footer'))
    .some((footer) => {
      const within = (node: Node): boolean => (node.tag === 'KestrelUiButton' && /common\.cancel|cancelLabel|stopLabel|mediaReplace\.stop/.test(words(node))) || (node.children ?? []).some(within)
      return within(footer)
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

function writtenOut(expression: string): string[] {
  return [...expression.matchAll(/'([\w-]+)'|(?:^|[{,])\s*([a-zA-Z][\w-]*)\s*(?=:)/g)].map((match) => match[1] ?? match[2] ?? '').filter(Boolean)
}

function placedClasses(source: string): Placed[] {
  return elements(source).flatMap((element) => {
    const allowed = PLACED[element.tag ?? '']
    if (!allowed) return []
    return (element.props ?? [])
      .flatMap((prop) => {
        if (prop.type === ATTRIBUTE && prop.name === 'class') return (prop.value?.content ?? '').split(/\s+/).filter(Boolean)
        return prop.type === DIRECTIVE && prop.arg?.content === 'class' ? writtenOut(prop.exp?.content ?? '') : []
      })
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

const INSET = /^(var\(--k-space-(4|6|8)\)|[468]px)$/
const BADGE_PADDING = /^(0(px)?|[12]px|var\(--k-space-2\)) (var\(--k-space-(4|6|8)\)|[468]px)$/

function drawsBadge(rule: Rule): boolean {
  return /--k-radius-(sm|md|full)/.test(value(rule, 'border-radius'))
    && (INSET.test(value(rule, 'padding-inline')) || BADGE_PADDING.test(value(rule, 'padding')))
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

interface Found {
  file: string
  name: string
}

interface Exception extends Found {
  reason: string
}

const BADGE_EXCEPTIONS: Exception[] = [
  { file: 'components/MediaVariantChip.vue', name: '.media-variant-chip', reason: 'laid over a picture on the inverse ground, which no badge tone has' },
  { file: 'components/MediaUploadTile.vue', name: '.media-upload-tile__processing', reason: 'a caption across the foot of a picture on the overlay ground, which no badge tone has' },
  { file: 'components/InsightsGraphPanel.vue', name: '.insights-graph-panel__chip', reason: 'an event name set as tinted code, without the mark every toned badge carries' },
]

const DOT_EXCEPTIONS: Exception[] = [
  { file: 'components/EditorStatus.vue', name: '.editor-status__dot', reason: 'coloured by the tone of the button around it, whose tone names the status dot does not have' },
  { file: 'components/EditorStatus.vue', name: '.editor-status-live__dot', reason: 'coloured by the tone of the button around it, whose tone names the status dot does not have' },
]

const PLACE_EXCEPTIONS: Exception[] = [
  { file: 'components/EditorStatus.vue', name: '.editor-status-pill', reason: 'the status pill sits 4 px from its edges, a padding no badge size has' },
]

function subjectOf(selector: string): string {
  const subject = selector.replace(/:(deep|where)\(([^)]*)\)$/, '$2').split(/\s*[\s>+~]\s*/).at(-1) ?? ''
  return subject.match(/(\.[\w-]+)+/)?.[0] ?? subject
}

function drawn(draws: (rule: Rule) => boolean): Found[] {
  return outsideRules.filter(draws).flatMap((rule) => rule.selectors.map((selector) => ({ file: rule.file, name: subjectOf(selector) })))
}

const same = (one: Found, other: Found): boolean => one.file === other.file && one.name === other.name

function offenders(found: Found[], exceptions: Exception[]): string[] {
  return [...new Set(found.filter((copy) => !exceptions.some((entry) => same(entry, copy))).map(({ file, name }) => `${file} ${name}`))].sort()
}

const withTriggerClass = outsideKit.filter((source) => setsTriggerClass(source.source)).map((source) => source.name)
const withBadge = drawn(drawsBadge)
const withDot = drawn(drawsDot)

function restyled(): Found[] {
  const all = [...outsideKit.flatMap(styleRules), ...globalRules]
  return outsideKit.flatMap((source) => restyles(all, placedClasses(source.source)).map((rule) => ({ file: source.name, name: rule })))
}

describe('copies of kit parts in the admin', () => {
  it('leaves the button of a row menu to the menu', () => {
    expect(withTriggerClass).toEqual([])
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

  it('closes a notice with the one dismiss button', () => {
    expect(outsideKit.filter((source) => dismissesByHand(source.source)).map((source) => source.name)).toEqual([])
  })

  it('cancels a dialog with the one cancel button of its footer', () => {
    expect(outsideKit.filter((source) => cancelsByHand(source.source)).map((source) => source.name)).toEqual([])
  })

  it('only places a badge, dot or loading text from outside, by a class written out in class or :class', () => {
    const excepted = (copy: Found): boolean => PLACE_EXCEPTIONS.some((entry) => entry.file === copy.file && copy.name.startsWith(`${entry.name} {`))
    expect([...new Set(restyled().filter((copy) => !excepted(copy)).map(({ file, name }) => `${file} ${name}`))]).toEqual([])
  })

  it('keeps an exception only where the copy is still there, with its reason', () => {
    for (const [entries, found] of [[BADGE_EXCEPTIONS, withBadge], [DOT_EXCEPTIONS, withDot]] as const) {
      for (const entry of entries) {
        expect(entry.reason.length, entry.name).toBeGreaterThan(20)
        expect(found.some((copy) => same(entry, copy)), entry.name).toBe(true)
      }
    }
    const placed = restyled()
    for (const entry of PLACE_EXCEPTIONS) {
      expect(entry.reason.length, entry.name).toBeGreaterThan(20)
      expect(placed.some((copy) => copy.file === entry.file && copy.name.startsWith(`${entry.name} {`)), entry.name).toBe(true)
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
    expect(spinnerWithWords('<template><p><KestrelUiSpinner /><span>{{ a }}</span></p></template>')).toBe(true)
    expect(spinnerWithWords('<template><p><KestrelUiSpinner /><KestrelUiIcon name="x" /></p></template>')).toBe(false)
    for (const css of ['border-radius: var(--k-radius-sm); padding: 2px var(--k-space-6)', 'border-radius: var(--k-radius-sm); padding-inline: 6px', 'border-radius: var(--k-radius-md); padding-inline: var(--k-space-6)']) {
      expect(drawsBadge(rulesOf('a', `.a { ${css}; font-size: var(--k-text-sm) }`)[0]!), css).toBe(true)
    }
    expect(placedClasses('<template><KestrelUiBadge :class="{ one: a, \'two-b\': b }">x</KestrelUiBadge></template>').map(({ name }) => name)).toEqual(['one', 'two-b'])
    expect(placedClasses('<template><KestrelUiStatusDot :class="a ? \'one\' : \'two\'" /></template>').map(({ name }) => name)).toEqual(['one', 'two'])
    expect(subjectOf('.x > .y__z:hover')).toBe('.y__z')
    const badgeClass = placedClasses('<template><KestrelUiBadge class="y">x</KestrelUiBadge></template>')
    expect(restyles(rulesOf('a', '.x .y { margin: 0; position: absolute }'), badgeClass)).toEqual([])
    expect(restyles(rulesOf('a', '.x .y { line-height: 1 } .y .z { color: red }'), badgeClass)).toEqual(['.y { line-height }'])
    expect(restyles(rulesOf('a', '.x :deep(.y) { min-block-size: 1rem }'), badgeClass)).toEqual(['.y { min-block-size }'])
    const blockClass = placedClasses('<template><KestrelUiLoadingText class="y">x</KestrelUiLoadingText></template>')
    expect(restyles(rulesOf('a', '.y { padding: 1rem; min-block-size: 1rem; color: red }'), blockClass)).toEqual(['.y { color }'])
  })

  it('recognises a dismiss or cancel button drawn by hand', () => {
    expect(dismissesByHand('<template><KestrelUiButton icon="x" :aria-label="t(\'toast.dismiss\')" /></template>')).toBe(true)
    expect(dismissesByHand('<template><KestrelUiButton icon="x" :aria-label="t(\'common.remove\')" /></template>')).toBe(false)
    expect(cancelsByHand('<template><A><template #footer><div><KestrelUiButton>{{ t(\'common.cancel\') }}</KestrelUiButton></div></template></A></template>')).toBe(true)
    expect(cancelsByHand('<template><A><template #footer><KestrelUiDialogCancel /></template></A></template>')).toBe(false)
    expect(cancelsByHand('<template><form><KestrelUiButton>{{ t(\'common.cancel\') }}</KestrelUiButton></form></template>')).toBe(false)
  })

  it('scans the whole app', () => {
    expect(outsideKit.length).toBeGreaterThan(100)
    expect(outsideRules.length).toBeGreaterThan(500)
  })
})
