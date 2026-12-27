import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { compileString } from 'sass'
import { describe, expect, it } from 'vitest'

const APP = fileURLToPath(new URL('../../', import.meta.url))
const SCSS_DIR = fileURLToPath(new URL('./', import.meta.url))

function compiled(source: string): string {
  const rewritten = source.replace(/'(?:\.\.\/)+assets\/scss\/([^']+)'/g, `'${SCSS_DIR}$1'`)
  return compileString(rewritten, { loadPaths: [SCSS_DIR] }).css
}

function stylesheets(): { name: string; css: string }[] {
  return readdirSync(APP, { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.vue') || (name.endsWith('.scss') && !name.endsWith('_tokens.scss')))
    .flatMap((name) => {
      const source = readFileSync(join(APP, name), 'utf8')
      const blocks = name.endsWith('.vue')
        ? [...source.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((match) => match[1] ?? '')
        : [source]
      return blocks.map((block) => ({ name, css: compiled(block) }))
    })
}

function unpaired(css: string): string[] {
  const out: string[] = []
  for (const rule of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const body = rule[2] ?? ''
    const size = /font-size:\s*var\(--k-text-([a-z]+)\)/.exec(body)?.[1]
    if (size === undefined) continue
    const leading = /line-height:\s*([^;]+)/.exec(body)?.[1]?.trim()
    if (leading !== `var(--k-leading-${size})` && leading !== '1')
      out.push(`${(rule[1] ?? '').trim()} (text-${size}, line-height ${leading ?? 'inherited'})`)
  }
  return out
}

describe('admin type scale', () => {
  it('flags a size set without its own leading', () => {
    expect(
      unpaired(
        '.a { font-size: var(--k-text-xl); }\n.b { font-size: var(--k-text-lg); line-height: var(--k-leading-md); }',
      ),
    ).toHaveLength(2)
    expect(
      unpaired(
        '.a { font-size: var(--k-text-xl); line-height: var(--k-leading-xl); }\n.b { font-size: var(--k-text-sm); line-height: 1; }',
      ),
    ).toEqual([])
  })

  it('sets every text size together with the leading that belongs to it', () => {
    const offenders = stylesheets().flatMap(({ name, css }) =>
      unpaired(css).map((rule) => `${relative(APP, join(APP, name))}: ${rule}`),
    )
    expect(offenders).toEqual([])
  })
})
