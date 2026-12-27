import { cpSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { createPersistenceSqlite } from '@michaelthielemann/kestrel-persistence-sqlite/impl'
import { silentLogger } from '@michaelthielemann/kestrel/logger'
import { PLUGIN_API } from '../../../scripts/kestrel-engine-range.mjs'
import { createLayerPlugin } from './plugin'
import { tempDir } from '../../../test-setup/temp-dir.ts'

const FIXTURE = resolve(dirname(fileURLToPath(import.meta.url)), '__fixtures__', 'site-3.0')
const dirs: string[] = []

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe("the layer's upgrade plugin", () => {
  it("reports stored link targets outside the allowed schemes and the body that breaks the block schema from the data command's hook", async () => {
    const dir = tempDir('kestrel-layer-plugin-')
    dirs.push(dir)
    const db = createPersistenceSqlite({ file: join(dir, 'kestrel.db') }, { logger: silentLogger })
    try {
      await db.ensureCollection('pages', { slug__en: 'string', body__en: 'json' })
      await db.createOne('pages', {
        id: 'p1',
        slug__en: 'home',
        body__en: [
          { type: 'hero', props: { heading: 'Welcome', cta: { type: 'external', url: 'javascript:alert(1)' } } },
        ],
      })
      const plugin = createLayerPlugin()
      const findings = (await plugin.dataFindings?.(db, FIXTURE, undefined)) ?? []
      expect(findings.map((f) => [f.rule, f.severity])).toEqual([
        ['data/link-target', 'error'],
        ['data/block-body', 'warning'],
      ])
      expect(findings[0]?.message).toContain('p1 (en)')
      expect(findings[1]?.message).toContain('/props/cta/url')
      expect(findings[1]?.message).toContain('p1 (en)')
    } finally {
      db.close()
    }
  })

  it('keeps the link-target findings in the run when the body check cannot run, and reports that it did not', async () => {
    const dir = tempDir('kestrel-layer-plugin-')
    dirs.push(dir)
    const project = join(dir, 'project')
    cpSync(FIXTURE, project, { recursive: true })
    writeFileSync(join(project, 'shared', 'field-types.ts'), "throw new Error('broken field types');\n")
    const db = createPersistenceSqlite({ file: join(dir, 'kestrel.db') }, { logger: silentLogger })
    try {
      await db.ensureCollection('pages', { slug__en: 'string', body__en: 'json' })
      await db.createOne('pages', {
        id: 'p1',
        slug__en: 'home',
        body__en: [
          { type: 'hero', props: { heading: 'Welcome', cta: { type: 'external', url: 'javascript:alert(1)' } } },
        ],
      })
      const findings = (await createLayerPlugin().dataFindings?.(db, project, undefined)) ?? []
      expect(findings.map((f) => [f.id, f.severity])).toEqual([
        ['data/link-target:pages.body', 'error'],
        ['data/block-body:not-checked', 'warning'],
        ['data/field-bounds:not-checked', 'warning'],
        ['data/missing-reference:not-checked', 'warning'],
        ['data/required-gaps:not-checked', 'warning'],
      ])
      expect(findings[1]?.message).toContain('broken field types')
    } finally {
      db.close()
    }
  })

  it("declares plugin API 8, the first that hands its rules the starting kestrel version and reads a field's stored type", () => {
    expect(createLayerPlugin().dataFindings).toBeTypeOf('function')
    expect(createLayerPlugin().ops).toBeTypeOf('function')
    expect(PLUGIN_API).toBe(9)
  })
})
