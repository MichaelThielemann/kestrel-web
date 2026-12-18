import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const APP = fileURLToPath(new URL('../../', import.meta.url))
const TOKEN_FILE = '_tokens.scss'
const HEX = /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?![\w-])/gi
const COLOUR_ATTRIBUTE = /\s(?:fill|stroke|color|stop-color|flood-color|lighting-color|style)\s*=\s*("[^"]*"|'[^']*')/gi

function files(extensions: string[]): string[] {
  return readdirSync(APP, { recursive: true, encoding: 'utf8' })
    .filter((name) => extensions.some((extension) => name.endsWith(extension)))
    .filter((name) => !name.endsWith(TOKEN_FILE))
    .map((name) => join(APP, name))
}

function withoutComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')
}

function hexInStyles(css: string): string[] {
  return [...withoutComments(css).matchAll(HEX)].map((match) => match[0])
}

function hexInTemplate(template: string): string[] {
  return [...template.matchAll(COLOUR_ATTRIBUTE)].flatMap((match) => [...(match[1] ?? '').matchAll(HEX)].map((hex) => hex[0]))
}

function offenders(): string[] {
  const out: string[] = []
  for (const file of files(['.scss', '.css'])) {
    for (const hex of hexInStyles(readFileSync(file, 'utf8'))) out.push(`${relative(APP, file)}: ${hex}`)
  }
  for (const file of files(['.vue'])) {
    const source = readFileSync(file, 'utf8')
    const styles = [...source.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((match) => match[1] ?? '').join('\n')
    const template = /<template>([\s\S]*)<\/template>/.exec(source)?.[1] ?? ''
    for (const hex of [...hexInStyles(styles), ...hexInTemplate(template)]) out.push(`${relative(APP, file)}: ${hex}`)
  }
  return out
}

describe('admin colours', () => {
  it('finds a hex colour in a declaration and in a colour attribute', () => {
    expect(hexInStyles('.a { color: #1c2128; border: 1px solid #FFF; }')).toEqual(['#1c2128', '#FFF'])
    expect(hexInTemplate('<rect fill="#000" /><path stroke=\'#abcdef80\' />')).toEqual(['#000', '#abcdef80'])
  })

  it('ignores interpolation, comments and fragment links', () => {
    expect(hexInStyles('#{$root} .a { color: var(--k-text); } /* #fff */')).toEqual([])
    expect(hexInTemplate('<a href="#add">x</a><template #default />')).toEqual([])
  })

  it('names colours only through the token set, never as hex values', () => {
    expect(offenders()).toEqual([])
  })
})
