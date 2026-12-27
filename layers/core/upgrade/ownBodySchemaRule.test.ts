import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { SourceRuleContext } from '@michaelthielemann/kestrel-upgrade/plugin'
import { tempDir } from '../../../test-setup/temp-dir.ts'
import { ownBodySchemaRule } from './ownBodySchemaRule'

const PANEL = `<script setup lang="ts">
defineProps({ heading: textField(), text: richtextField(), cover: mediaField(), rows: repeaterField({ fields: { target: linkField(), text: richtextField() } }) })
defineBlock({ label: 'Panel' })
</script>

<template><p /></template>
`
const PLAIN = PANEL.replace(/defineProps\(.*\)/, 'defineProps({ heading: textField() })')
const MODEL = `export const model = { locales: ["en"], defaultLocale: "en", types: {
  pages: { kind: "multi", fields: { body: { type: "json" } } },
  notes: { kind: "multi", fields: { body: { type: "json" } } },
  news: { kind: "multi", mount: true, fields: { body: { type: "json" } } },
  events: { kind: "multi", mount: true, fields: { body: { type: "json" } } },
  welcome: { kind: "single", fields: { body: { type: "json" } } },
  imprint: { kind: "single", fields: { body: { type: "json" } } },
} };
export const contentModel = model;
export const contentTypes = model.types;
export default model;
`

function contextOf(
  panel: string,
  bodies: readonly string[],
  schema: Record<string, unknown> = { type: 'array' },
): SourceRuleContext {
  const root = tempDir('kestrel-web-own-body-')
  const files = {
    'app/blocks/Panel.vue': panel,
    'shared/model.ts': MODEL,
    'shared/collections-ui.ts': 'export default { welcome: { editor: "blocks" } };\n',
    ...Object.fromEntries(bodies.map((name) => [`schemas/${name}.body.json`, JSON.stringify(schema)])),
  }
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, file)), { recursive: true })
    writeFileSync(join(root, file), content)
  }
  return { root, scratch: root, readFile: () => undefined, answers: new Map() }
}

describe('ownBodySchemaRule', () => {
  it('names for each body with a schema of the project what the server protects in its blocks, as information', async () => {
    const ctx = contextOf(PANEL, ['notes', 'news', 'welcome', 'imprint'])
    const findings = await ownBodySchemaRule.check(ctx)
    expect(findings.map(({ id, severity, where, fix }) => [id, severity, where.file, fix.kind])).toEqual(
      ['notes', 'news', 'welcome'].map((name) => [
        `preset/own-body-schema:${name}`,
        'info',
        join(ctx.root, 'schemas', `${name}.body.json`),
        'none',
      ]),
    )
    expect(findings[0]?.message).toContain('cleans the rich text at panel.text, panel.rows.text')
    expect(findings[0]?.message).toContain('refuses an unsafe link address at panel.rows.target.url')
    expect(findings[0]?.message).toContain('records the file or entry at panel.cover')
    expect(findings[0]?.suggestion).toContain('kestrel upgrade data')
  })

  it('says of a schema that takes no list that the server protects nothing in it', async () => {
    for (const schema of [
      { type: 'object', properties: { blocks: { type: 'array' } } },
      { $ref: '#/$defs/body', $defs: { body: { properties: { blocks: {} }, required: ['blocks'] } } },
    ]) {
      const [finding, ...others] = await ownBodySchemaRule.check(contextOf(PANEL, ['notes'], schema))
      expect(others).toEqual([])
      expect(finding).toMatchObject({ id: 'preset/own-body-schema:notes', severity: 'info', fix: { kind: 'none' } })
      expect(finding?.message).toContain(
        '"notes.body" is checked against schemas/notes.body.json, which takes no list of blocks',
      )
      expect(finding?.message).toContain('the server protects nothing in it that the schema does not mark')
      expect(finding?.suggestion).toContain('format: "html"')
      expect(finding?.suggestion).toContain('x-kestrel-ref')
    }
    const [either] = await ownBodySchemaRule.check(contextOf(PANEL, ['notes'], { type: ['array', 'object'] }))
    expect(either?.message).toContain('cleans the rich text at panel.text')
  })

  it('names a reference the server cannot follow as an error, since it does not start with it', async () => {
    const ctx = contextOf(PANEL, ['notes'], { type: 'array', items: { $ref: 'https://example.org/block.json' } })
    const [finding, ...others] = await ownBodySchemaRule.check(ctx)
    expect(others).toEqual([])
    expect(finding).toMatchObject({
      id: 'preset/own-body-schema:notes',
      severity: 'error',
      where: { file: join(ctx.root, 'schemas', 'notes.body.json') },
      fix: { kind: 'manual' },
    })
    expect(finding?.message).toContain(
      'the server does not start with schemas/notes.body.json, the schema of "notes.body": the reference "$ref": "https://example.org/block.json" at #/items cannot be followed',
    )
    expect(finding?.suggestion).toBe('refer to the part with "$ref" and a JSON Pointer, such as "#/$defs/block"')
  })

  it('finds nothing where no body has a schema of the project, or no block holds anything the server protects', async () => {
    expect(await ownBodySchemaRule.check(contextOf(PANEL, ['imprint']))).toEqual([])
    expect(await ownBodySchemaRule.check(contextOf(PLAIN, ['notes']))).toEqual([])
  })
})
