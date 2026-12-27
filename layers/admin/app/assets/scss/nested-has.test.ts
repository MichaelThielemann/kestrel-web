import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { compileString, Logger } from 'sass'
import { parse } from 'vue/compiler-sfc'
import { describe, expect, it } from 'vitest'

const ROOT = fileURLToPath(new URL('../../../../../', import.meta.url))
const FOLDERS = ['layers', 'playground', 'e2e/fixtures', '.storybook', 'packages/create-kestrel/template']
const SKIPPED = /(^|\/)(node_modules|\.nuxt|\.output|dist)\//

const files = FOLDERS.flatMap((folder) =>
  readdirSync(join(ROOT, folder), { recursive: true, encoding: 'utf8' }).map(
    (name) => `${folder}/${name.replaceAll('\\', '/')}`,
  ),
).filter((name) => /\.(vue|scss|css)$/.test(name) && !SKIPPED.test(name))

function nestsHas(selector: string): boolean {
  const open: boolean[] = []
  for (let at = 0; at < selector.length; at++) {
    if (selector.startsWith(':has(', at)) {
      if (open.includes(true)) return true
      open.push(true)
      at += 4
    } else if (selector[at] === '(') open.push(false)
    else if (selector[at] === ')') open.pop()
  }
  return false
}

function selectorsNestingHas(css: string): string[] {
  return [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}@;]+)\{/g)]
    .map((match) => (match[1] ?? '').trim())
    .filter(nestsHas)
}

function compiled(body: string, name: string): string {
  return compileString(body.replace(/@import\s+['"][^'"]*['"];?/g, ''), {
    url: pathToFileURL(join(ROOT, name)),
    logger: Logger.silent,
  }).css
}

function sheets(name: string): string[] {
  const source = readFileSync(join(ROOT, name), 'utf8')
  if (name.endsWith('.css')) return [source]
  if (name.endsWith('.scss')) return [source.replace(/^\s*\/\/.*$/gm, ''), compiled(source, name)]
  return parse(source).descriptor.styles.map((style) =>
    style.lang === 'scss' ? compiled(style.content, name) : style.content,
  )
}

describe('the styles of the layers', () => {
  it('never put :has() inside :has(), which a browser drops as invalid', () => {
    expect(
      files.flatMap((name) =>
        sheets(name)
          .flatMap(selectorsNestingHas)
          .map((selector) => `${name} ${selector}`),
      ),
    ).toEqual([])
  })

  it('tells a nested :has() from two side by side', () => {
    expect(selectorsNestingHas('.a:has(.b:has(.c)) { color: red }')).toHaveLength(1)
    expect(selectorsNestingHas('.a:has(> :is(.b, .c:has(.d))) { color: red }')).toHaveLength(1)
    expect(selectorsNestingHas('.a:has(.b) .c:has(.d), .e:has(.f):has(.g), .h:not(:has(.i)) { color: red }')).toEqual(
      [],
    )
    expect(
      selectorsNestingHas(compiled('.a:has(.b) { &:has(.c) { color: red } .d:has(&) { color: red } }', 'x.scss')),
    ).toHaveLength(1)
  })

  it('scans every layer', () => {
    expect(files.length).toBeGreaterThan(200)
    for (const folder of ['layers/admin/', 'layers/public/', 'playground/', 'packages/create-kestrel/template/'])
      expect(
        files.some((name) => name.startsWith(folder)),
        folder,
      ).toBe(true)
  })
})
