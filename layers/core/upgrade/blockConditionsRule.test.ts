import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import type { SourceRuleContext } from '@michaelthielemann/kestrel-upgrade/plugin'
import { blockConditionsRule } from './blockConditionsRule'
import { tempDir } from '../../../test-setup/temp-dir.ts'

const FIXTURE = fileURLToPath(new URL('./__fixtures__/block-conditions', import.meta.url))
const VALID = fileURLToPath(new URL('./__fixtures__/block-conditions-valid', import.meta.url))
const created: string[] = []

afterEach(() => {
  while (created.length > 0) rmSync(created.pop()!, { recursive: true, force: true })
})

function contextOf(fixture: string): SourceRuleContext {
  const root = tempDir('kestrel-web-block-conditions-')
  created.push(root)
  cpSync(fixture, root, { recursive: true })
  return {
    root,
    scratch: root,
    readFile: (file) => {
      try {
        return readFileSync(file, 'utf8')
      } catch {
        return undefined
      }
    },
    answers: new Map(),
  }
}

describe('blockConditionsRule', () => {
  it("reports every block prop whose condition the build refuses, one error per prop, with the build's message", async () => {
    const ctx = contextOf(FIXTURE)
    writeFileSync(
      join(ctx.root, 'app', 'blocks', 'Teaser.vue'),
      readFileSync(join(ctx.root, 'app', 'blocks', 'Teaser.vue'), 'utf8').replace(
        '  plain:',
        "  shape: textField({ label: { en: 'Shape', de: 'Form' }, condition: { and: 'kind' } }),\n  plain:",
      ),
    )
    const findings = await blockConditionsRule.check(ctx)
    const own = findings.filter((finding) => finding.where.file?.startsWith(join(ctx.root, 'app')))
    expect(own.map((finding) => finding.id)).toEqual([
      'blocks/condition:teaser.code',
      'blocks/condition:teaser.price',
      'blocks/condition:teaser.rows.note',
      'blocks/condition:teaser.shape',
    ])
    expect(
      findings.every(
        (finding) => finding.severity === 'error' && finding.tier === 'source' && finding.fix.kind === 'manual',
      ),
    ).toBe(true)
    expect(own[0]?.message).toBe(
      'Block "teaser": the field "code" cannot be shown, because its condition matches "kind" against /^a\\-b$/, which is not a valid pattern with the u flag. Rewrite the pattern so it is valid with the u flag.',
    )
    expect(own[1]?.message).toContain(
      'Block "teaser": the required field "price" cannot be checked by the server, because its condition compares "kind" with gt to a string',
    )
    expect(own[2]?.message).toContain('Block "teaser", field "rows": the field "note" cannot be shown')
    expect(own[3]?.message).toContain(
      'Block "teaser": the field "shape" cannot be shown, because its condition is not one the admin can evaluate: "and" of its condition does not hold a list of conditions',
    )
    expect(own[0]?.where.file).toBe(join(ctx.root, 'app', 'blocks', 'Teaser.vue'))
    expect(own[0]?.docs).toContain('#blocks-condition')
  })

  it('reports a required prop whose pattern the server cannot check, with what to write instead', async () => {
    const ctx = contextOf(VALID)
    writeFileSync(
      join(ctx.root, 'app', 'blocks', 'Ahead.vue'),
      "<script setup lang=\"ts\">\ndefineProps({\n  kind: textField(),\n  code: textField({ required: true, condition: { field: 'kind', op: { regexp: 'a(?=b)' } } }),\n})\ndefineBlock({ label: 'Ahead' })\n</script>\n<template><p /></template>\n",
    )
    const [finding] = await blockConditionsRule.check(ctx)
    expect(finding?.message).toBe(
      'Block "ahead": the required field "code" cannot be checked by the server, because its condition matches "kind" against /a(?=b)/, which the server cannot check: it uses look-ahead. Use a condition the schema can state, or make the field optional.',
    )
    expect(finding?.suggestion).toContain('without look-around and back-references')
  })

  it('reports a required repeater row field in collectionsUi whose condition the start refuses, also one of a declared type and in a nested list', async () => {
    const ctx = contextOf(VALID)
    mkdirSync(join(ctx.root, 'shared'))
    writeFileSync(
      join(ctx.root, 'shared', 'model.ts'),
      'export const contentModel = { locales: ["de"], types: { posts: { kind: "multi", fields: { rows: { type: "json" }, lists: { type: "json" }, fine: { type: "json" } } } } };\n',
    )
    writeFileSync(
      join(ctx.root, 'shared', 'field-types.ts'),
      'export default { code: { storage: "text", schema: { type: "string" } } };\n',
    )
    const row = (pattern: string, type: string) =>
      `{ kind: { type: 'text' }, code: { type: '${type}', required: true, condition: { field: 'kind', op: { regexp: '${pattern}' } } } }`
    const list = (fields: string) => `{ type: 'repeater', options: { fields: ${fields} } }`
    writeFileSync(
      join(ctx.root, 'shared', 'collections-ui.ts'),
      `export default { posts: { fieldOverrides: { rows: ${list(row('a(?=b)', 'code'))}, lists: ${list(`{ inner: ${list(row('(a)\\\\1', 'text'))} }`)}, fine: ${list(row('^\\\\u{41}', 'code'))} } } };\n`,
    )
    const findings = await blockConditionsRule.check(ctx)
    const file = join(ctx.root, 'shared', 'collections-ui.ts')
    expect(findings.map((finding) => [finding.id, finding.severity, finding.where.file])).toEqual([
      ['blocks/condition:collectionsUi.posts.rows', 'error', file],
      ['blocks/condition:collectionsUi.posts.lists', 'error', file],
    ])
    expect(findings[0]?.message).toContain('posts.rows: the required field "code" cannot be checked by the server')
    expect(findings[0]?.message).toContain('it uses look-ahead')
    expect(findings[1]?.message).toContain(
      'posts.lists, field "inner": the required field "code" cannot be checked by the server',
    )
    expect(findings[1]?.message).toContain('it uses a back-reference')
  })

  it('leaves a required prop alone whose condition the block schema can state', async () => {
    const findings = await blockConditionsRule.check(contextOf(FIXTURE))
    expect(findings.map((finding) => finding.id)).not.toContain('blocks/condition:teaser.sku')
  })

  it('checks the blocks of every layer the project extends, and reports a block it cannot read without dropping the others', async () => {
    const ctx = contextOf(FIXTURE)
    const findings = await blockConditionsRule.check(ctx)
    const base = findings.filter((finding) => finding.where.file?.startsWith(join(ctx.root, 'base')))
    expect(base.map((finding) => finding.id)).toEqual([
      'blocks/condition:base/app/blocks/Broken.vue',
      'blocks/condition:card.badge',
    ])
    expect(base[0]?.message).toContain(
      'base/app/blocks/Broken.vue could not be read as a block, so its conditions were not checked: ',
    )
    expect(base[0]?.message).toContain('defineBlock tag "Wide" must match')
    expect(findings.some((finding) => finding.id === 'blocks/condition:teaser.code')).toBe(true)
  })

  it('reports a zone field that names no time zone prop of its block, under the rule of the other block problems', async () => {
    const ctx = contextOf(VALID)
    writeFileSync(
      join(ctx.root, 'app', 'blocks', 'Zoned.vue'),
      "<script setup lang=\"ts\">\ndefineProps({\n  starts: datetimeField({ zoneField: 'zone' }),\n  ends: datetimeField({ zoneField: 'title' }),\n  title: textField(),\n})\ndefineBlock({ label: 'Zoned' })\n</script>\n<template><p /></template>\n",
    )
    const findings = await blockConditionsRule.check(ctx)
    expect(findings.map((finding) => [finding.id, finding.rule, finding.severity])).toEqual([
      ['blocks/condition:zone-field-missing:zoned.starts', 'blocks/condition', 'error'],
      ['blocks/condition:zone-field-type:zoned.ends', 'blocks/condition', 'error'],
    ])
    expect(findings[0]?.message).toBe(
      'Block "zoned": the field "starts" takes its time zone from zoneField "zone", but the same block declares no field "zone"',
    )
  })

  it('is quiet about blocks whose conditions the build accepts, required props included', async () => {
    expect(await blockConditionsRule.check(contextOf(VALID))).toEqual([])
  })
})
