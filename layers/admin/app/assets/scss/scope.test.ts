import { readdirSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { compile, compileString } from 'sass'
import { describe, expect, it } from 'vitest'

const entry = fileURLToPath(new URL('./main.scss', import.meta.url))
const css = compile(entry).css

function sourcesIn(directories: string[]): { name: string; source: string; file: string }[] {
  const roots = directories.map((relative) => fileURLToPath(new URL(relative, import.meta.url)))
  return roots.flatMap((root) =>
    readdirSync(root, { recursive: true, encoding: 'utf8' })
      .filter((name) => name.endsWith('.vue'))
      .map((name) => ({ name, file: join(root, name), source: readFileSync(join(root, name), 'utf8') })),
  )
}

function vueSources(): { name: string; source: string; file: string }[] {
  return sourcesIn(['../../components', '../../pages'])
}

const FOREIGN_IMPORT = "@import '@vue-flow/core/dist/style.css';"

function utilityClassesUsed(source: string): string[] {
  return [...source.matchAll(/\bu-[a-z0-9-]+/g)].map((match) => match[0])
}

const ROOTS = [':is(.admin, .admin-portal)', ':where(.admin, .admin-portal)', '.admin', '.admin-portal']
const DOCUMENT_SELECTORS = [':root[data-theme=light]', ':root[data-theme=dark]']
const BODY_SELECTOR = 'body.admin-body'

function splitSelectors(group: string): string[] {
  const out: string[] = []
  let depth = 0
  let current = ''
  for (const char of group) {
    if (char === '(') depth += 1
    if (char === ')') depth -= 1
    if (char === ',' && depth === 0) {
      out.push(current.trim())
      current = ''
      continue
    }
    current += char
  }
  if (current.trim()) out.push(current.trim())
  return out
}

function selectorsOf(source: string): string[] {
  const withoutKeyframes = source.replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '')
  return [...withoutKeyframes.matchAll(/([^{}]+)\{/g)]
    .map((match) => (match[1] ?? '').trim())
    .filter((group) => group.length > 0 && !group.startsWith('@'))
    .flatMap(splitSelectors)
}

function unscoped(selectors: string[]): string[] {
  return selectors.filter((selector) => {
    if (DOCUMENT_SELECTORS.includes(selector)) return false
    const rest = selector.replace(/^:root\[data-theme[^\]]*\]\s+/, '')
    return !ROOTS.some(
      (root) => rest === root || [' ', ':', '[', '.'].some((next) => rest.startsWith(`${root}${next}`)),
    )
  })
}

function rootedTwice(selectors: string[]): string[] {
  return selectors.filter((selector) => selector.split(ROOTS[0] ?? '').length > 2)
}

function rootStateBelowRoot(selectors: string[]): string[] {
  return selectors.filter((selector) => {
    if (!selector.startsWith(`${ROOTS[0] ?? ''} `)) return false
    return /\.admin(--|\.)/.test(selector.slice((ROOTS[0] ?? '').length))
  })
}

describe('admin stylesheet scope', () => {
  const selectors = selectorsOf(css)

  it('compiles to rules', () => {
    expect(selectors.length).toBeGreaterThan(20)
  })

  it('names the admin root once per selector, so a parent reference never nests the root inside itself', () => {
    expect(rootedTwice(selectors)).toEqual([])
    expect(rootedTwice([':is(.admin, .admin-portal) .a :is(.admin, .admin-portal) .b'])).toHaveLength(1)
  })

  it('writes a state class of the root element compound with the root, never below it', () => {
    expect(rootStateBelowRoot(selectors)).toEqual([])
    expect(
      rootStateBelowRoot([
        ':is(.admin, .admin-portal) .admin--rail-collapsed .x',
        ':is(.admin, .admin-portal) .admin.foo',
        '.admin.admin--rail-collapsed .x',
        ':is(.admin, .admin-portal) .admin__rail',
      ]),
    ).toHaveLength(2)
  })

  it('uses no cascade layer, so unlayered consumer rules cannot outrank it', () => {
    expect(css).not.toContain('@layer')
  })

  it('binds every rule to the admin root except the one body reset selector', () => {
    expect(unscoped(selectors)).toEqual([BODY_SELECTOR])
  })

  it('limits the body reset selector to margin, declared exactly once', () => {
    const blocks = [...css.matchAll(/body\.admin-body\s*\{([^}]*)\}/g)].map((match) => match[1] ?? '')
    expect(blocks.length).toBe(1)
    const declared = (blocks[0] ?? '')
      .split(';')
      .map((declaration) => declaration.split(':')[0]?.trim() ?? '')
      .filter((property) => property.length > 0)
    expect(declared).toEqual(['margin'])
  })

  it('declares only the document-root properties the admin owns', () => {
    const allowed = new Set(['color-scheme', 'scroll-behavior'])
    const declared = [...css.matchAll(/:root\[data-theme[^\]]*\]\s*\{([^}]*)\}/g)]
      .filter((match) => !ROOTS.some((root) => (match[0] ?? '').includes(root)))
      .flatMap((match) => (match[1] ?? '').split(';'))
      .map((declaration) => declaration.split(':')[0]?.trim() ?? '')
      .filter((property) => property.length > 0)
    expect(declared.length).toBeGreaterThan(0)
    expect(declared.filter((property) => !allowed.has(property))).toEqual([])
  })

  it('pins every inherited property on the admin root so consumer body rules cannot reach in', () => {
    const rootBlock =
      [...css.matchAll(/:is\(\.admin, \.admin-portal\)\s*\{([^}]*)\}/g)]
        .map((match) => match[1] ?? '')
        .find((body) => body.includes('font-family')) ?? ''
    const pinned = rootBlock.split(';').map((declaration) => declaration.split(':')[0]?.trim() ?? '')
    const required = [
      'font-family',
      'font-size',
      'font-weight',
      'font-style',
      'font-variant',
      'line-height',
      'letter-spacing',
      'word-spacing',
      'color',
      '-webkit-text-fill-color',
      'text-align',
      'text-indent',
      'text-transform',
      'text-shadow',
      'white-space',
      'word-break',
      'hyphens',
      'list-style',
      'cursor',
      'caret-color',
      'accent-color',
      'visibility',
    ]
    expect(required.filter((property) => !pinned.includes(property))).toEqual([])
  })

  it('keeps the blanket inherit rules free of kit declarations that would tie with them', () => {
    const componentDir = fileURLToPath(new URL('../../components', import.meta.url))
    const files = readdirSync(componentDir, { recursive: true, encoding: 'utf8' })
      .filter((name) => name.endsWith('.vue'))
      .map((name) => join(componentDir, name))
    const blanket = [
      'caret-color',
      'word-spacing',
      'text-indent',
      'text-shadow',
      'hyphens',
      'font-variant',
      'visibility',
    ]
    const allowedTracking = [
      'admin-account__avatar',
      'block-picker-details__heading',
      'block-picker__group-heading',
      'ui-tabs__item',
      'ui-stat__value',
    ]
    const offenders: string[] = []
    for (const file of files) {
      const source = readFileSync(file, 'utf8')
      for (const property of blanket) {
        if (
          property === 'hyphens' &&
          /(ui-field(set)?|block-fields|transfer-entries|ui-dialog)__title|\.path-text|\.insights-name|\.ui-code|record-name--file|images-failures__media|ui-copy-box__text|ui-reference-list__label/.test(
            source,
          )
        )
          continue
        if (new RegExp(`^\\s*${property}\\s*:`, 'm').test(source)) offenders.push(`${basename(file)}: ${property}`)
      }
      if (/^\s*letter-spacing\s*:/m.test(source) && !allowedTracking.some((name) => source.includes(name))) {
        offenders.push(`${basename(file)}: letter-spacing outside the tracked allow list`)
      }
    }
    expect(offenders).toEqual([])
  })

  it('owns every shared layout utility itself, so a view gets it without mounting an unrelated component', () => {
    const files = vueSources()
    const declared = new Set(selectors.flatMap((selector) => utilityClassesUsed(selector)))
    const missing = new Set<string>()
    for (const file of files) {
      for (const name of utilityClassesUsed(file.source)) {
        if (!declared.has(name)) missing.add(`${file.name}: ${name}`)
      }
    }
    expect([...missing]).toEqual([])

    const localised = files
      .filter((file) => new RegExp(`\\.u-[a-z0-9-]*\\s*[{,]`).test(file.source.split('<style')[1] ?? ''))
      .map((file) => file.name)
    expect(localised).toEqual([])
  })

  it('makes the shared scroll container scroll rather than clip', () => {
    const rule = /\.u-scroll\s*\{([^}]*)\}/.exec(css)?.[1] ?? ''
    expect(rule).toContain('overflow: auto')
    expect(rule).toContain('min-height: 0')
  })

  it('gives the admin its own selection, placeholder and marker styling', () => {
    expect(css).toContain('::selection')
    expect(css).toContain('::placeholder')
    expect(css).toContain('::marker')
    for (const pseudo of ['::selection', '::placeholder', '::marker']) {
      const unbound = selectorsOf(css).filter((selector) => selector.includes(pseudo))
      expect(unscoped(unbound)).toEqual([])
    }
  })

  it('binds every global style block of every component, page and layout to the admin root', () => {
    const offenders: string[] = []
    for (const { name, file, source } of sourcesIn(['../../components', '../../pages', '../../layouts'])) {
      for (const block of source.matchAll(/<style([^>]*)>([\s\S]*?)<\/style>/g)) {
        const attributes = block[1] ?? ''
        if (/\bscoped\b/.test(attributes)) continue
        const body = (block[2] ?? '').replace(FOREIGN_IMPORT, '')
        for (const line of body.split('\n')) {
          if (/@import\b/.test(line)) offenders.push(`${name}: ${line.trim()}`)
        }
        const compiled = /lang="scss"/.test(attributes) ? compileString(body, { url: pathToFileURL(file) }).css : body
        const selectors = selectorsOf(compiled)
        for (const selector of [...unscoped(selectors), ...rootedTwice(selectors), ...rootStateBelowRoot(selectors)])
          offenders.push(`${name}: ${selector}`)
      }
    }
    expect(offenders).toEqual([])
  })

  it('has no development-only guard that disables stylesheets of the project under /admin', () => {
    const offenders = sourcesIn([
      '../../utils',
      '../../composables',
      '../../plugins',
      '../../middleware',
      '../../layouts',
    ])
      .filter((file) => /\.(ts|vue)$/.test(file.name) && !file.name.endsWith('.test.ts'))
      .filter((file) => /['"]not all['"]|kestrel-admin-style-guard/.test(file.source))
      .map((file) => file.name)
    expect(offenders).toEqual([])
  })

  it('lets the foreign flow stylesheet in as the only global import', () => {
    const importing = vueSources()
      .filter((file) => file.source.includes(FOREIGN_IMPORT))
      .map((file) => file.name)
    expect(importing).toEqual(['InsightsGraphCanvas.vue'])
  })

  it('treats a rule on the admin root element itself as bound when it compounds onto the root class', () => {
    expect(unscoped(['.admin.admin--rail-collapsed .admin__rail', '.admin-nav', '.admin__rail'])).toEqual([
      '.admin-nav',
      '.admin__rail',
    ])
  })
})
