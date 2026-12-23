import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { compile, compileString } from 'sass'
import { boundaryCast } from '#kestrel/cast'
import { parse } from 'vue/compiler-sfc'
import { describe, expect, it } from 'vitest'

const APP = fileURLToPath(new URL('../../', import.meta.url))
const ELEMENT = 1
const ATTRIBUTE = 6
const DIRECTIVE = 7

const RAW_TAGS = new Set(['ul', 'ol', 'li', 'details', 'summary'])
const LINK_TAGS = new Set(['a', 'nuxtlink', 'routerlink'])
const LIST_TAGS = new Set(['ul', 'ol', 'kestreluirowlist'])

interface Node {
  type: number
  tag?: string
  name?: string
  value?: { content: string }
  arg?: { content?: string }
  exp?: { content?: string }
  props?: Node[]
  children?: Node[]
  loc: { start: { line: number } }
}

interface Found {
  tag: string
  line: number
  classes: string[]
  ancestors: string[]
}

interface Styles {
  classes: Set<string>
  selectors: string[]
  linkDefault: boolean
}

interface Source {
  name: string
  file: string
  source: string
}

function sfcSources(roots: string[]): Source[] {
  return roots.flatMap((root) => {
    const dir = join(APP, root)
    return readdirSync(dir, { recursive: true, encoding: 'utf8' })
      .filter((name) => name.endsWith('.vue'))
      .map((name) => ({ name: join(root, name), file: join(dir, name), source: readFileSync(join(dir, name), 'utf8') }))
  })
}

function classTokens(text: string): string[] {
  return [...text.matchAll(/-?[_a-zA-Z][\w-]*/g)].map((match) => match[0])
}

function classesOf(element: Node): string[] {
  const classes: string[] = []
  for (const prop of element.props ?? []) {
    if (prop.type === ATTRIBUTE && prop.name === 'class') classes.push(...classTokens(prop.value?.content ?? ''))
    if (prop.type === DIRECTIVE && prop.name === 'bind' && prop.arg?.content === 'class') {
      for (const literal of (prop.exp?.content ?? '').matchAll(/(['"`])([^'"`]*)\1/g)) classes.push(...classTokens(literal[2] ?? ''))
    }
  }
  return classes
}

function walk(node: Node, found: Found[], inList = false, ancestors: string[] = []): void {
  const element = node.type === ELEMENT
  const tag = (element ? node.tag ?? '' : '').toLowerCase()
  const classes = element ? classesOf(node) : []
  const itemOfList = tag === 'li' && inList
  if ((RAW_TAGS.has(tag) || LINK_TAGS.has(tag)) && !itemOfList) {
    found.push({ tag: node.tag ?? '', line: node.loc.start.line, classes, ancestors })
  }
  for (const child of node.children ?? []) walk(child, found, inList || LIST_TAGS.has(tag), [...ancestors, ...classes])
}

function rawElements(source: string): Found[] {
  const ast = parse(source).descriptor.template?.ast
  const found: Found[] = []
  if (ast) walk(boundaryCast<Node>(ast, 'json'), found)
  return found
}

function stylesOf(css: string): Styles {
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const selectors: string[] = []
  for (const group of withoutComments.matchAll(/([^{}]+)\{/g)) {
    if ((group[1] ?? '').trim().startsWith('@')) continue
    selectors.push(...(group[1] ?? '').split(',').map((selector) => selector.trim()))
  }
  const classes = new Set(selectors.flatMap((selector) => [...selector.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map((match) => match[1] ?? '')))
  return { classes, selectors, linkDefault: selectors.some((selector) => /(^|[\s(,])a(?![\w-])/.test(selector) && !selector.includes('.ui-')) }
}

function styleBlocks(source: Source): string {
  return [...source.source.matchAll(/<style([^>]*)>([\s\S]*?)<\/style>/g)]
    .map((block) => {
      const body = (block[2] ?? '').replace(/@import\s+['"][^'"]*['"];?/g, '')
      return /lang="scss"/.test(block[1] ?? '') ? compileString(body, { url: pathToFileURL(source.file) }).css : body
    })
    .join('\n')
}

function targetsTag(selector: string, tag: string): boolean {
  return new RegExp(`(^|[\\s>+~)])${tag}(?![\\w-])`).test(selector)
}

function unstyled(source: string, styles: Styles): Found[] {
  return rawElements(source).filter((element) => {
    const tag = element.tag.toLowerCase()
    if (LINK_TAGS.has(tag)) return !styles.linkDefault
    if (element.classes.some((name) => styles.classes.has(name))) return false
    return !element.ancestors.some((name) => styles.selectors.some((selector) => selector.includes(`.${name}`) && targetsTag(selector, tag)))
  })
}

const ADMIN_ROOTS = ['components', 'pages', 'layouts']
const sources = sfcSources(ADMIN_ROOTS)
const corpus = stylesOf([compile(fileURLToPath(new URL('./main.scss', import.meta.url))).css, ...sources.map(styleBlocks)].join('\n'))

const EXCEPTIONS: { file: string; tag: string; reason: string }[] = []

function key(file: string, tag: string): string {
  return `${file.replaceAll('\\', '/')}: <${tag.toLowerCase()}>`
}

describe('raw elements in admin components', () => {
  const kitFree = sources.filter((source) => !source.name.startsWith(`components${'/'}ui${'/'}`))

  it('styles every list, list item, link and disclosure outside the kit through a class that has a rule', () => {
    const allowed = new Set(EXCEPTIONS.map((entry) => key(entry.file, entry.tag)))
    const offenders = kitFree.flatMap((source) =>
      unstyled(source.source, corpus)
        .map((element) => `${key(source.name, element.tag)} line ${element.line}`)
        .filter((entry) => !allowed.has(entry.replace(/ line \d+$/, ''))),
    )
    expect(offenders).toEqual([])
  })

  it('gives every exception a reason and an element that still exists', () => {
    for (const entry of EXCEPTIONS) {
      expect(entry.reason.length, key(entry.file, entry.tag)).toBeGreaterThan(20)
      const source = sources.find((candidate) => candidate.name === entry.file)
      expect(source, entry.file).toBeDefined()
      expect(unstyled(source?.source ?? '', corpus).some((element) => element.tag.toLowerCase() === entry.tag.toLowerCase()), key(entry.file, entry.tag)).toBe(true)
    }
  })

  it('reports a list whose class has no rule, as the referrer list had', () => {
    const referrerList = `<template>
  <ul class="referrer-list">
    <li v-for="r in refs" :key="r.id">
      <NuxtLink :to="referrerPath(r)">{{ labelOf(r) }}</NuxtLink>
    </li>
  </ul>
</template>`
    const styles = stylesOf('.ui-reference-list { margin: 0 } .admin a { color: red }')
    expect(unstyled(referrerList, styles).map((element) => element.tag)).toEqual(['ul'])
    expect(unstyled(referrerList, stylesOf('.referrer-list { list-style: none } .admin a { color: red }'))).toEqual([])
  })

  it('accepts a list, disclosure or summary through its own class, a bound class or a rule of an ancestor class', () => {
    const styles = stylesOf('.plain { margin: 0 } .is-open { margin: 0 } .group summary { cursor: pointer } .group > ul { margin: 0 }')
    expect(unstyled('<template><ul class="plain"><li>x</li></ul></template>', styles)).toEqual([])
    expect(unstyled(`<template><details :class="{ 'is-open': open }"><summary class="plain">x</summary></details></template>`, styles)).toEqual([])
    expect(unstyled('<template><div class="group"><details class="plain"><summary>x</summary></details><ul><li>x</li></ul></div></template>', styles)).toEqual([])
    expect(unstyled('<template><KestrelUiButton>x</KestrelUiButton></template>', styles)).toEqual([])
  })

  it('reports a list without a class and a class without a rule', () => {
    const styles = stylesOf('.plain { margin: 0 }')
    expect(unstyled('<template><ul><li>x</li></ul></template>', styles)).toHaveLength(1)
    expect(unstyled('<template><ul class="other"><li>x</li></ul></template>', styles)).toHaveLength(1)
    expect(unstyled('<template><li>x</li></template>', styles)).toHaveLength(1)
    expect(unstyled('<template><details class="plain"><summary>x</summary></details></template>', styles).map((element) => element.tag)).toEqual(['summary'])
  })

  it('takes the items of the kit row list as list items', () => {
    const styles = stylesOf('.plain { margin: 0 }')
    expect(unstyled('<template><KestrelUiRowList><li>x</li></KestrelUiRowList></template>', styles)).toEqual([])
    expect(unstyled('<template><KestrelUiRowList><ul><li>x</li></ul></KestrelUiRowList></template>', styles).map((element) => element.tag)).toEqual(['ul'])
  })

  it('does not take the rule of a sibling element for the style of this one', () => {
    const styles = stylesOf('.group > ul { margin: 0 }')
    expect(unstyled('<template><div class="group"><ol><li>x</li></ol></div></template>', styles).map((element) => element.tag)).toEqual(['ol'])
  })

  it('leaves a link without a class to the admin link style, which exists', () => {
    expect(corpus.linkDefault).toBe(true)
    expect(unstyled('<template><a href="#">x</a></template>', stylesOf('.admin a { color: red }'))).toEqual([])
    expect(unstyled('<template><NuxtLink to="/">x</NuxtLink></template>', stylesOf('.x { margin: 0 }'))).toHaveLength(1)
  })

  it('scans the components, pages and layouts it expects', () => {
    expect(kitFree.length).toBeGreaterThan(100)
    expect(relative(APP, sources[0]?.file ?? '')).toMatch(/^components/)
  })
})

const KIT_TAGS: Record<string, string> = { code: 'KestrelUiCode', dl: 'KestrelUiFactList', details: 'KestrelUiDisclosure' }

const KIT_EXCEPTIONS: { file: string; tag: string; reason: string }[] = [
  { file: 'components/InsightsGraphPanel.vue', tag: 'dl', reason: 'contract lists in the narrow graph panel, spaced by the panel itself' },
  { file: 'components/InsightsStepCard.vue', tag: 'details', reason: 'the whole step card folds, with a summary row of name, badge and text' },
  { file: 'components/MediaDetail.vue', tag: 'dl', reason: 'file facts with labels and values at opposite edges, each pair on its own line' },
]

function elementsOfTheKit(source: string): { tag: string; line: number }[] {
  const found: { tag: string; line: number }[] = []
  const visit = (node: Node): void => {
    if (node.type === ELEMENT && Object.hasOwn(KIT_TAGS, node.tag ?? '')) found.push({ tag: node.tag ?? '', line: node.loc.start.line })
    for (const child of node.children ?? []) visit(child)
  }
  const ast = parse(source).descriptor.template?.ast
  if (ast) visit(boundaryCast<Node>(ast, 'json'))
  return found
}

describe('elements the kit has a primitive for', () => {
  const outsideKit = sfcSources(['.']).filter((source) => !source.name.startsWith(`components${'/'}ui${'/'}`))

  it('are written through the primitive everywhere in the admin outside the kit', () => {
    const allowed = new Set(KIT_EXCEPTIONS.map((entry) => key(entry.file, entry.tag)))
    const offenders = outsideKit.flatMap((source) =>
      elementsOfTheKit(source.source)
        .filter((element) => !allowed.has(key(source.name, element.tag)))
        .map((element) => `${key(source.name, element.tag)} line ${element.line}: use ${KIT_TAGS[element.tag]}`),
    )
    expect(offenders).toEqual([])
  })

  it('keeps an exception only for an element that is still there, with its reason', () => {
    for (const entry of KIT_EXCEPTIONS) {
      expect(entry.reason.length, key(entry.file, entry.tag)).toBeGreaterThan(20)
      const source = outsideKit.find((candidate) => candidate.name === entry.file)
      expect(elementsOfTheKit(source?.source ?? '').map((element) => element.tag), key(entry.file, entry.tag)).toContain(entry.tag)
    }
  })

  it('reports each of the three elements, however deep, and no primitive', () => {
    const template = '<template><div><p><code>a</code></p><dl><dt>b</dt></dl><details><summary>c</summary></details><KestrelUiCode>d</KestrelUiCode></div></template>'
    expect(elementsOfTheKit(template).map((element) => element.tag)).toEqual(['code', 'dl', 'details'])
  })

  it('scans the whole app', () => {
    expect(outsideKit.length).toBeGreaterThan(100)
    expect(outsideKit.some((source) => source.name === 'pages/admin/system.vue')).toBe(true)
  })
})
