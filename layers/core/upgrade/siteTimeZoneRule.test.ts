import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { SourceRuleContext } from '@michaelthielemann/kestrel-upgrade/plugin'
import { siteTimeZoneRule } from './siteTimeZoneRule'
import { tempDir } from '../../../test-setup/temp-dir.ts'

const created: string[] = []

afterEach(() => {
  while (created.length > 0) rmSync(created.pop()!, { recursive: true, force: true })
})

function projectWith(files: Record<string, string>): SourceRuleContext {
  const root = tempDir('kestrel-web-site-zone-')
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

const EVENT_BLOCK =
  '<script setup lang="ts">\ndefineBlock({ props: { period: dateRangeField({ mode: "date" }) } })\n</script>\n'

describe('siteTimeZoneRule', () => {
  it('warns about a project with date fields in its model and its blocks and no site time zone, naming the files', async () => {
    const ctx = projectWith({
      'nuxt.config.ts': 'export default defineNuxtConfig({ extends: ["@michaelthielemann/kestrel-web"] });\n',
      'shared/model.ts': 'export const contentTypes = { events: { fields: { starts: { type: "date" } } } };\n',
      'app/blocks/Event.vue': EVENT_BLOCK,
      'app/blocks/Hero.vue': '<script setup lang="ts">\ndefineBlock({ props: { heading: textField() } })\n</script>\n',
    })
    const findings = await siteTimeZoneRule.check(ctx)
    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({ rule: 'config/site-time-zone', severity: 'warning', fix: { kind: 'manual' } })
    expect(findings[0]?.message).toContain('shared/model.ts, app/blocks/Event.vue declare date fields')
    expect(findings[0]?.docs).toContain('#config-site-time-zone')
  })

  it('warns about a declared field type stored as a date', async () => {
    const ctx = projectWith({
      'shared/field-types.ts': 'export default defineFieldTypes({ day: { storage: "date", schema: {} } });\n',
    })
    expect((await siteTimeZoneRule.check(ctx))[0]?.message).toContain('shared/field-types.ts declare date fields')
  })

  it('stays quiet when nuxt.config.ts or an .env file sets the site time zone', async () => {
    const files = {
      'shared/model.ts': 'export const contentTypes = { events: { fields: { starts: "date" } } };\n',
      'app/blocks/Event.vue': EVENT_BLOCK,
    }
    expect(
      await siteTimeZoneRule.check(
        projectWith({
          ...files,
          'nuxt.config.ts':
            'export default defineNuxtConfig({ runtimeConfig: { public: { kestrelTimeZone: "Europe/Berlin" } } });\n',
        }),
      ),
    ).toEqual([])
    expect(
      await siteTimeZoneRule.check(projectWith({ ...files, '.env': 'NUXT_PUBLIC_KESTREL_TIME_ZONE=Europe/Berlin\n' })),
    ).toEqual([])
  })

  it('stays quiet for a block whose only date range is in mode time, and warns once it has another', async () => {
    const times =
      'defineBlock({ props: { hours: dateRangeField({ mode: "time", required: true }), shift: dateRangeField({ fromLabel: { en: "Starts" }, mode: "time" }) } })'
    expect(
      await siteTimeZoneRule.check(
        projectWith({ 'app/blocks/Hours.vue': `<script setup lang="ts">\n${times}\n</script>\n` }),
      ),
    ).toEqual([])
    const both = 'defineBlock({ props: { hours: dateRangeField({ mode: "time" }), period: dateRangeField() } })'
    expect(
      (
        await siteTimeZoneRule.check(
          projectWith({ 'app/blocks/Hours.vue': `<script setup lang="ts">\n${both}\n</script>\n` }),
        )
      )[0]?.message,
    ).toContain('app/blocks/Hours.vue declare date fields')
  })

  it('stays quiet for a project without date fields, even where its model names the storage types', async () => {
    const ctx = projectWith({
      'shared/model.ts':
        'export type ContentFieldType = "text" | "date" | "json";\nexport const contentTypes = { pages: { fields: { title: "text" } } };\n',
    })
    expect(await siteTimeZoneRule.check(ctx)).toEqual([])
  })
})
