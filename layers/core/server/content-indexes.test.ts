import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { bootPlaygroundPreset, type BootedPreset } from './__fixtures__/boot-preset'
import { tempDir } from '../../../test-setup/temp-dir.ts'

const SCHEMA = fileURLToPath(new URL('../pipelines/__fixtures__/pages.body.json', import.meta.url))

function indexedColumns(file: string, table: string): string[] {
  const db = new DatabaseSync(file, { readOnly: true })
  try {
    const names = db
      .prepare(`PRAGMA index_list(${table})`)
      .all()
      .flatMap((row) => (typeof row.name === 'string' && row.name.startsWith(`${table}_idx_`) ? [row.name] : []))
    return names
      .map((name) =>
        db
          .prepare(`PRAGMA index_info(${name})`)
          .all()
          .map((row) => String(row.name))
          .join(' '),
      )
      .sort()
  } finally {
    db.close()
  }
}

describe('the indexes a collection of the content model declares', () => {
  let appRoot: string
  let preset: BootedPreset | undefined

  beforeEach(() => {
    appRoot = tempDir('kestrel-web-content-indexes-')
    process.env.KESTREL_APP_ROOT = appRoot
    process.env.KESTREL_BLOCK_SCHEMA = SCHEMA
  })

  afterEach(async () => {
    await preset?.kestrel.stop()
    preset = undefined
    delete process.env.KESTREL_APP_ROOT
    delete process.env.KESTREL_BLOCK_SCHEMA
    rmSync(appRoot, { recursive: true, force: true })
  })

  it('are built on the table of the collection at the start, one per locale of a localized field, beside the one on updatedAt that every collection has', async () => {
    preset = await bootPlaygroundPreset(appRoot, undefined, { indexes: { pages: [['slug'], ['accent', 'updatedAt']] } })
    expect(indexedColumns(join(appRoot, 'kestrel.db'), 'pages')).toEqual([
      'accent updatedAt',
      'slug__de',
      'slug__en',
      'updatedAt',
    ])
    expect(indexedColumns(join(appRoot, 'kestrel.db'), 'blog')).toEqual(['updatedAt'])
  }, 60_000)

  it('leaves a collection without a declaration with the index on updatedAt alone', async () => {
    preset = await bootPlaygroundPreset(appRoot)
    expect(indexedColumns(join(appRoot, 'kestrel.db'), 'pages')).toEqual(['updatedAt'])
  }, 60_000)
})
