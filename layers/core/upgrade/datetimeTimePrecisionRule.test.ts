import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { Edit, SourceRuleContext } from '@michaelthielemann/kestrel-upgrade/plugin'
import { datetimeTimePrecisionRule } from './datetimeTimePrecisionRule'
import { tempDir } from '../../../test-setup/temp-dir.ts'

const created: string[] = []

afterEach(() => {
  while (created.length > 0) rmSync(created.pop()!, { recursive: true, force: true })
})

function projectWith(files: Record<string, string>): SourceRuleContext {
  const root = tempDir('kestrel-web-time-precision-')
  created.push(root)
  for (const [rel, content] of Object.entries(files)) {
    const full = join(root, rel)
    mkdirSync(dirname(full), { recursive: true })
    writeFileSync(full, content)
  }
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

function apply(source: string, edits: readonly Edit[]): string {
  return [...edits]
    .sort((a, b) => b.start - a.start)
    .reduce((text, edit) => `${text.slice(0, edit.start)}${edit.text}${text.slice(edit.end)}`, source)
}

function block(call: string): string {
  return `<script setup lang="ts">\ndefineBlock({ props: { start: ${call}, end: datetimeField() } })\n</script>\n`
}

async function rewritten(call: string): Promise<string> {
  const source = block(call)
  const ctx = projectWith({ 'app/blocks/Hours.vue': source })
  const findings = await datetimeTimePrecisionRule.check(ctx)
  expect(findings).toHaveLength(1)
  const fix = findings[0]!.fix
  if (fix.kind !== 'auto') throw new Error('expected an automatic fix')
  return apply(source, fix.edits)
}

describe('datetimeTimePrecisionRule', () => {
  it('rewrites a datetimeField with precision time to timeField and leaves other date fields alone', async () => {
    expect(await rewritten('datetimeField({ precision: "time" })')).toBe(block('timeField()'))
  })

  it('keeps the other options of the call', async () => {
    expect(await rewritten('datetimeField({ label: "Start", precision: "time", required: true })')).toBe(
      block('timeField({ label: "Start", required: true })'),
    )
    expect(await rewritten("datetimeField({ precision: 'time', label: { en: 'Start (24h)', de: 'Beginn' } })")).toBe(
      block("timeField({ label: { en: 'Start (24h)', de: 'Beginn' } })"),
    )
    expect(await rewritten('datetimeField({ label: "Start", precision: "time" })')).toBe(
      block('timeField({ label: "Start" })'),
    )
  })

  it('reports the file and the line', async () => {
    const ctx = projectWith({ 'app/blocks/Hours.vue': block('datetimeField({ precision: "time" })') })
    const [finding] = await datetimeTimePrecisionRule.check(ctx)
    expect(finding).toMatchObject({ id: 'model/datetime-time-precision:app/blocks/Hours.vue', severity: 'error' })
    expect(finding?.message).toContain('app/blocks/Hours.vue declares a datetimeField with precision "time" at line 2')
  })

  it('finds nothing in a project without the removed precision', async () => {
    const ctx = projectWith({
      'app/blocks/Event.vue': block('datetimeField({ precision: "date" })'),
      'shared/collections-ui.ts':
        'export default { events: { fieldOverrides: { starts: { options: { precision: "datetime" } } } } };\n',
    })
    expect(await datetimeTimePrecisionRule.check(ctx)).toEqual([])
  })

  it('asks for a new time field and a migration for a collection field and does not edit', async () => {
    const ctx = projectWith({
      'shared/collections-ui.ts':
        'export default {\n  events: { fieldOverrides: { opens: { options: { precision: "time" } } } },\n};\n',
    })
    const [finding] = await datetimeTimePrecisionRule.check(ctx)
    expect(finding).toMatchObject({
      id: 'model/datetime-time-precision:shared/collections-ui.ts',
      severity: 'error',
      fix: { kind: 'manual' },
    })
    expect(finding?.message).toContain('at line 2')
    expect(finding?.suggestion).toContain('type "time"')
  })
})
