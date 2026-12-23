import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { imageFailureKeys } from '../utils/image-failures'
import { redirectRuleError } from '../utils/redirect-rule-errors'
import { replicationNoteView } from '../utils/replication-notes'
import { de } from './de'
import { en } from './en'

const scope = fileURLToPath(new URL('../../../../node_modules/@michaelthielemann/', import.meta.url))
const DECLARATION = /export declare const ([A-Z][A-Z0-9_]*_(?:CODES|REASONS))\b/g
const DATA_TIME = 'holds the data of 2026-03-04T05:06:07.000Z'

interface Wording {
  keysOf: (code: string) => string[]
  belongs: (key: string) => boolean
}

const wordings: Record<string, Wording> = {
  IMAGE_FAILURE_CODES: {
    keysOf: (code) => {
      const { cause, fix, editorFix } = imageFailureKeys(code)
      if (code === 'unknown') return [cause]
      if (cause !== `images.failure.${code}`) return []
      return [cause, fix, editorFix].filter((key) => key !== undefined)
    },
    belongs: (key) => key.startsWith('images.failure.') || key.startsWith('images.fix.') || key.startsWith('images.fixEditor.'),
  },
  REPLICATION_NOTE_CODES: {
    keysOf: (code) => [...new Set([replicationNoteView(code, '').summaryKey, replicationNoteView(code, DATA_TIME).summaryKey])].filter((key) => key === `replication.notes.${code}` || key === `replication.notes.${code}.at`),
    belongs: (key) => key.startsWith('replication.notes.') && key !== 'replication.notes.unknown',
  },
  REDIRECT_RULE_REASONS: {
    keysOf: (code) => {
      const keys = (['from', 'to', 'status', undefined] as const).flatMap((field) => [{ path: '/a' }, {}].map((path) => redirectRuleError((key) => key, { reason: code, ...(field === undefined ? {} : { field }), ...path })?.text))
      return [...new Set(keys.filter((key) => key !== undefined))]
    },
    belongs: (key) => key.startsWith('redirects.reason.'),
  },
}

function declarations(dir: string): string[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.d.ts'))
    .flatMap((file) => [...readFileSync(join(dir, file), 'utf8').matchAll(DECLARATION)].map((match) => match[1]!))
}

const lists = readdirSync(scope)
  .filter((name) => name === 'kestrel' || name.startsWith('kestrel-'))
  .flatMap((name) => [...new Set(declarations(join(scope, name, 'dist')))].map((list) => ({ name, list })))

async function codesOf(name: string, list: string): Promise<string[]> {
  for (const entry of ['', '/impl']) {
    const exports: unknown = await import(/* @vite-ignore */ `@michaelthielemann/${name}${entry}`)
    const value: unknown = typeof exports === 'object' && exports !== null ? Reflect.get(exports, list) : undefined
    if (Array.isArray(value)) return value.map(String)
    if (typeof value === 'object' && value !== null) return Object.keys(value)
  }
  throw new Error(`${list} is declared by ${name} but not exported`)
}

const catalogs = { en: Object.keys(en), de: Object.keys(de) }

describe('the code lists the installed kestrel packages export under a name ending in _CODES or _REASONS', () => {
  it('finds the lists the admin words', () => {
    expect(lists.map(({ list }) => list)).toEqual(expect.arrayContaining(Object.keys(wordings)))
  })

  it.each(lists)('has a text for every code of $list of $name in German and English, and no text without a code', async ({ name, list }) => {
    const wording = wordings[list]
    expect(wording, `the admin has no wording for the list ${list}`).toBeDefined()
    const keys = new Map((await codesOf(name, list)).map((code) => [code, wording!.keysOf(code)]))
    const used = new Set([...keys.values()].flat())
    for (const [lang, catalog] of Object.entries(catalogs)) {
      const missing = [...keys].filter(([, own]) => own.length === 0 || own.some((key) => !catalog.includes(key))).map(([code]) => code)
      expect(missing, `${lang}: codes without a text`).toEqual([])
      expect(catalog.filter((key) => wording!.belongs(key) && !used.has(key)), `${lang}: texts without a code`).toEqual([])
    }
  })
})
