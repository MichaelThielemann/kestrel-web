import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const appDir = fileURLToPath(new URL('..', import.meta.url))
const BUILDER = 'utils/form-marks.ts'

const fieldMarks = String.raw`Object\.(?:keys|entries|values)\(\s*(?:\w+\.)?(?:errors|rowErrors)(?:\.value)?\s*\)`
const blockMarks = String.raw`(?:\w+\.)?blockErrors(?:\.value)?`
const allMarks = String.raw`(?:${fieldMarks}|\[\s*\.\.\.\s*${blockMarks}(?:\.\w+\(\))?\s*\]|Array\.from\(\s*${blockMarks}(?:\.\w+\(\))?)`

const LISTS = [
  new RegExp(String.raw`${allMarks}\s*\.(?!(?:some|every|length|includes)\b)\w+`, 'g'),
  new RegExp(String.raw`\.\.\.\s*${fieldMarks}`, 'g'),
  new RegExp(String.raw`\bof\s+(?:${fieldMarks}|${blockMarks}(?:\.\w+\(\))?)\s*\)\s*(?:\{[^}]*|[^;{\n]*)\.push\(`, 'g'),
]
const listsIn = (source: string) => LISTS.flatMap((list) => source.match(list) ?? [])

const sources = readdirSync(appDir, { recursive: true, encoding: 'utf8' }).filter((name) => /\.(?:ts|vue)$/.test(name) && !name.endsWith('.test.ts'))

describe('the list of what a form marks', () => {
  it('is built in one place, which knows the order of the form, the held input and the hidden fields', () => {
    expect(sources.filter((name) => listsIn(readFileSync(join(appDir, name), 'utf8')).length > 0)).toEqual([BUILDER])
  })

  it.each([
    'const keys = Object.keys(errors).filter((key) => errors[key])',
    'keys.push(...Object.keys(rowErrors))',
    'const names = Object.entries(form.errors)\n  .map(([name]) => name)',
    'return [...blockErrors.value].flatMap(([id]) => id)',
    'Array.from(ctx.blockErrors.value.keys()).join()',
    'for (const [name, cause] of Object.entries(errors)) {\n  if (cause) names.push(name)\n}',
    'for (const [id] of blockErrors.value) names.push(id)',
  ])('would find a second one: %s', (source) => {
    expect(listsIn(source)).not.toEqual([])
  })

  it.each([
    'for (const key of Object.keys(errors)) Reflect.deleteProperty(errors, key)',
    'const marked = Object.values(errors).some(Boolean) || blockErrors.value.size > 0',
    'const refused = new Set(ctx.blockErrors.value.keys())',
  ])('leaves alone what only asks or clears: %s', (source) => {
    expect(listsIn(source)).toEqual([])
  })
})
