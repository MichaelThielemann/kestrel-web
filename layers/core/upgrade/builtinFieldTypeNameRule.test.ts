import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { SourceRuleContext } from '@michaelthielemann/kestrel-upgrade/plugin'
import { builtinFieldTypeNameRule } from './builtinFieldTypeNameRule'
import { tempDir } from '../../../test-setup/temp-dir.ts'

const created: string[] = []

afterEach(() => {
  while (created.length > 0) rmSync(created.pop()!, { recursive: true, force: true })
})

function projectWith(files: Record<string, string>): SourceRuleContext {
  const root = tempDir('kestrel-web-builtin-type-')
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

describe('builtinFieldTypeNameRule', () => {
  it("reports a project's own time and timeZone types as well", async () => {
    const ctx = projectWith({
      'shared/field-types.ts':
        'export default defineFieldTypes({\n  time: { storage: "text", schema: {} },\n  timeZone: { storage: "text", schema: {} },\n});\n',
    })

    const findings = await builtinFieldTypeNameRule.check(ctx)

    expect(findings.map((finding) => [finding.id, finding.severity])).toEqual([
      ['model/builtin-field-type-name:time', 'error'],
      ['model/builtin-field-type-name:timeZone', 'error'],
    ])
  })

  it("reports a project's own dateRange type with its line", async () => {
    const ctx = projectWith({
      'shared/field-types.ts':
        'export default defineFieldTypes({\n  rating: { storage: "number", schema: {} },\n  dateRange: { storage: "json", schema: {} },\n});\n',
    })

    const findings = await builtinFieldTypeNameRule.check(ctx)

    expect(findings.map((finding) => [finding.id, finding.severity, finding.message])).toEqual([
      [
        'model/builtin-field-type-name:dateRange',
        'error',
        'shared/field-types.ts declares a field type "dateRange" at line 3, a name kestrel-web now builds in, so defineFieldTypes() refuses it',
      ],
    ])
  })

  it('finds a quoted key too', async () => {
    const ctx = projectWith({
      'shared/field-types.ts': 'export default defineFieldTypes({ "dateRange": { storage: "json", schema: {} } });\n',
    })
    expect(await builtinFieldTypeNameRule.check(ctx)).toHaveLength(1)
  })

  it('stays silent for other names, a longer name and a project without field types', async () => {
    expect(
      await builtinFieldTypeNameRule.check(
        projectWith({
          'shared/field-types.ts':
            'export default defineFieldTypes({ myDateRange: { storage: "json", schema: {} }, dateRanges: { storage: "json", schema: {} } });\n',
        }),
      ),
    ).toEqual([])
    expect(await builtinFieldTypeNameRule.check(projectWith({}))).toEqual([])
  })
})
