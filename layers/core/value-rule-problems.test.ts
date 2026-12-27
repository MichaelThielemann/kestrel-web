import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { createValidator } from '@michaelthielemann/kestrel-validate-jsonschema/impl'
import { silentLogger } from '@michaelthielemann/kestrel/logger'
import { brokenValueRules, type ValueKind } from '@michaelthielemann/kestrel-contracts/helpers/value-rules'
import { blockSchema } from './block-schema'
import { valueRules } from './bound-keywords'
import { fieldBoundSchemas } from './field-bounds'
import { extractBlockDef } from './modules/blocks/extract-block'
import { boundConflictProblems } from './pipelines/bound-conflicts'
import { matchesPattern } from './condition-engine'
import { valueRuleProblems } from './value-rule-problems'
import type { SerializedBlock, SerializedField } from './app/types/kestrel'

const root = dirname(fileURLToPath(import.meta.url))
const code = { pattern: '^[A-Z]{2}$', description: 'Two capital letters' }
const field = (type: string, options: Record<string, unknown>): SerializedField => ({
  type,
  required: false,
  unique: false,
  options,
})

const fields: Record<string, SerializedField> = {
  filled: field('text', { rules: ['noEmptyContent'] }),
  mail: field('text', { rules: ['noEmptyContent', 'email'] }),
  site: field('text', { rules: ['url'] }),
  code: field('text', { rules: [code], maxLength: 2 }),
  body: field('richtext', { rules: ['noEmptyContent'] }),
  rows: field('repeater', { fields: { code: field('text', { rules: [code], maxLength: 2 }) } }),
}
const samples = [
  '',
  ' ',
  'a',
  'AB',
  'ab',
  'a@b.de',
  ' a@b.de',
  'https://example.test/x',
  'javascript:alert(1)',
  '<p> </p>',
  '<p>&nbsp;</p>',
  '<p><img src="/a.png"></p>',
  '<p>x</p>',
]

describe('the rules of a field', () => {
  it('are refused by the server exactly where the admin finds them broken', async () => {
    const hero: SerializedBlock = { name: 'hero', fields }
    const validator = await createValidator(
      { schemas: { 'pages.body': blockSchema([hero]) }, maxDepth: 32, maxNodes: 1000 },
      root,
      silentLogger,
    )
    const differing: string[] = []
    for (const [name, one] of Object.entries(fields)) {
      if (name === 'rows') continue
      const kind: ValueKind = one.type === 'richtext' ? 'html' : 'text'
      for (const value of samples.filter((sample) => name !== 'code' || sample.length <= 2)) {
        const broken = brokenValueRules(value, valueRules(one.options), kind, matchesPattern).length > 0
        const refused = !validator.check('pages.body', [{ type: 'hero', props: { [name]: value } }]).ok
        if (broken !== refused)
          differing.push(`${name} with ${JSON.stringify(value)}: admin ${String(broken)}, server ${String(refused)}`)
      }
    }
    expect(differing).toEqual([])
    expect(validator.check('pages.body', [{ type: 'hero', props: { rows: [{ code: 'ab' }] } }]).ok).toBe(false)
    validator.close()
  })

  it('stand in the schema of a collection field and of a repeater row of one', () => {
    const types = {
      posts: {
        kind: 'multi' as const,
        fields: { mail: { type: 'text' }, intro: { type: 'richtext' }, rows: { type: 'json' } },
      },
    }
    const collectionsUi = {
      posts: {
        fieldOverrides: {
          mail: { options: { rules: ['email'] } },
          intro: { options: { rules: ['noEmptyContent'] } },
          rows: { type: 'repeater', options: { fields: { code: field('text', { rules: [code], maxLength: 2 }) } } },
        },
      },
    }
    const schemas = JSON.stringify(fieldBoundSchemas(types, collectionsUi))
    expect(schemas).toContain('"x-kestrel-rules":["email"]')
    expect(schemas).toContain('"x-kestrel-rules":["noEmptyContent"]')
    expect(schemas).toContain('"x-kestrel-rules":[{"pattern":"^[A-Z]{2}$"}]')
  })

  it.each([
    ['an unknown rule', 'text', { rules: ['phone'] }, '`rules` names "phone", which is no rule'],
    ['rules on a number', 'number', { rules: ['noEmptyContent'] }, 'a number field takes no `rules`'],
    ['a text rule on rich text', 'richtext', { rules: ['email'] }, 'rich text knows the rule noEmptyContent only'],
    [
      'email beside multiline',
      'text',
      { rules: ['email'], multiline: true },
      'the rule email stands beside `multiline`',
    ],
    ['a rule twice', 'text', { rules: ['url', 'url'] }, '`rules` names "url" twice'],
    ['a pattern without description', 'text', { rules: [{ pattern: 'a' }], maxLength: 4 }, 'has no `description`'],
    ['a pattern without maxLength', 'text', { rules: [code] }, 'stands without `maxLength`'],
    [
      'a pattern RE2 cannot read',
      'text',
      { rules: [{ pattern: 'a(?=b)', description: 'x' }], maxLength: 4 },
      'is no RE2 syntax',
    ],
    ['rules that are no list', 'text', { rules: 'email' }, 'not a list'],
  ])('refuse %s, naming the field', (_case, type, options, cause) => {
    const found = valueRuleProblems(type, options, 'f')
    expect(found.map((problem) => problem.path)).toEqual(['f'])
    expect(found[0]?.cause).toContain(cause)
    expect(found[0]?.hint).not.toBe('')
    expect(valueRuleProblems('repeater', { fields: { inner: { type, options } } }, 'rows')[0]?.path).toBe('rows.inner')
  })

  it('leave the options of a field type of the project alone', () => {
    expect(valueRuleProblems('colour', { rules: ['anything'] })).toEqual([])
  })

  it('stop the build of a block and the start of a collection that declares them wrongly', () => {
    const sfc = `<script setup lang="ts">\ndefineProps({ code: textField({ rules: ["email", "email"] }) })\n</script>\n<template><div /></template>\n`
    expect(() => extractBlockDef(sfc, 'Hero.vue')).toThrow(
      'Hero.vue: field "code": `rules` names "email" twice; remove one of the two',
    )
    expect(
      boundConflictProblems(
        { posts: { fields: { mail: { type: 'text' } } } },
        { posts: { fieldOverrides: { mail: { options: { rules: ['phone'] } } } } },
      ),
    ).toEqual([expect.objectContaining({ code: 'preset/field-rule-unusable' })])
  })

  it('are judged fast on a long input and by patterns that would backtrack', () => {
    const long = `${'a'.repeat(100_000)}!`
    const start = performance.now()
    for (const rules of [['noEmptyContent'], ['email'], ['url']] as const)
      brokenValueRules(long, rules, 'text', matchesPattern)
    brokenValueRules(long, ['noEmptyContent'], 'html', matchesPattern)
    for (const pattern of ['(a+)+$', '(.*a){12}$'])
      brokenValueRules(long.slice(0, 1000), [{ pattern }], 'text', matchesPattern)
    expect(performance.now() - start).toBeLessThan(250)
  })
})
