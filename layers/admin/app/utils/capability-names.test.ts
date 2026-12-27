import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { staticPipelineNames } from '#kestrel/pipelines'

const ROOT = fileURLToPath(new URL('../../../../', import.meta.url))
const MIN_CALLS = 150

const CALL = /\bcapabilities\??\.(has|route|hasPipeline|pipelineRoute)\(/g
const LITERAL = /^(?:'([^'\\]*)'|"([^"\\]*)"|`([^`\\$]*)`)$/

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry)
    if (statSync(full).isDirectory())
      return entry === 'node_modules' || entry === '__fixtures__' || entry === '__lint_fixtures__'
        ? []
        : sourceFiles(full)
    const wanted =
      (full.endsWith('.ts') || full.endsWith('.vue')) && !full.endsWith('.test.ts') && !full.endsWith('.generated.ts')
    return wanted ? [full] : []
  })
}

function splitTopLevel(text: string, separator: string): [string, string | null] {
  let depth = 0
  let quote: string | null = null
  for (let i = 0; i < text.length; i++) {
    const ch = text.charAt(i)
    if (quote !== null) {
      if (ch === '\\') i++
      else if (ch === quote) quote = null
    } else if (ch === "'" || ch === '"' || ch === '`') quote = ch
    else if (ch === '(' || ch === '[' || ch === '{') depth++
    else if (ch === ')' || ch === ']' || ch === '}') {
      if (depth === 0 && separator === ')') return [text.slice(0, i), text.slice(i + 1)]
      depth--
    } else if (depth === 0 && ch === separator) return [text.slice(0, i), text.slice(i + 1)]
  }
  return [text, null]
}

function literalOf(expression: string): string | null {
  const match = LITERAL.exec(expression.trim())
  return match === null ? null : (match[1] ?? match[2] ?? match[3] ?? null)
}

function namesOf(argument: string): string[] {
  const [condition, branches] = splitTopLevel(argument, '?')
  if (branches === null) {
    const name = literalOf(condition)
    return name === null ? [] : [name]
  }
  const [whenTrue, whenFalse] = splitTopLevel(branches, ':')
  return [whenTrue, whenFalse ?? ''].flatMap((branch) => {
    const name = literalOf(branch)
    return name === null ? [] : [name]
  })
}

function firstArgument(source: string, from: number): string {
  const [call] = splitTopLevel(source.slice(from), ')')
  return splitTopLevel(call, ',')[0]
}

interface Call {
  file: string
  method: string
  names: string[]
  argument: string
}

function callsIn(file: string, source: string): Call[] {
  return [...source.matchAll(CALL)].map((match) => {
    const argument = firstArgument(source, (match.index ?? 0) + match[0].length)
    return { file, method: match[1] ?? '', names: namesOf(argument), argument }
  })
}

const calls = ['layers/admin', 'layers/core', 'layers/public']
  .flatMap((layer) => sourceFiles(join(ROOT, layer)))
  .flatMap((file) => callsIn(file.slice(ROOT.length), readFileSync(file, 'utf8')))

describe('the pipeline names layer code asks the capability resolver for', () => {
  it('finds the calls it is meant to check', () => {
    expect(calls.filter((call) => call.names.length > 0).length).toBeGreaterThanOrEqual(MIN_CALLS)
  })

  it('are all names the preset knows', () => {
    const known = new Set<string>(staticPipelineNames)
    const unknown = calls.flatMap((call) =>
      call.names.filter((name) => !known.has(name)).map((name) => `${call.file}: ${call.method}('${name}')`),
    )
    expect(unknown).toEqual([])
  })

  it('leave consumer pipelines to the methods built for them', () => {
    const offenders = calls
      .filter((call) => call.method === 'hasPipeline' || call.method === 'pipelineRoute')
      .map((call) => call.file)
    expect(offenders).toEqual([])
  })

  it('skips no call whose name it cannot read', () => {
    const skipped = calls
      .filter((call) => call.names.length === 0)
      .map((call) => `${call.file}: ${call.method}(${call.argument.trim()})`)
    expect(skipped).toEqual([])
  })

  it('reads a ternary as two names and ignores a variable', () => {
    expect(namesOf("trash.value ? 'trashMedia' : 'deleteMedia'")).toEqual(['trashMedia', 'deleteMedia'])
    expect(namesOf('name')).toEqual([])
    expect(namesOf("'pagesStalestatus'")).toEqual(['pagesStalestatus'])
  })
})
