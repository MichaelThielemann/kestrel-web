import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { applyBlockLock, blockLockState } from './lock-apply'
import { BLOCK_LOCK_FILE, BLOCK_LOCK_RELEASE_VARIABLE, blockLockOf, renderBlockLock } from './lock'
import type { SerializedBlock } from '../../app/types/kestrel'
import { tempDir } from '../../../../test-setup/temp-dir.ts'

const hero: SerializedBlock = { name: 'hero', fields: { title: { type: 'text', required: true, unique: false } } }
const teaser: SerializedBlock = {
  name: 'teaser',
  fields: { text: { type: 'richtext', required: false, unique: false } },
}

let root: string
let lines: string[]

beforeEach(() => {
  root = tempDir('kestrel-block-lock-')
  lines = []
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

function writeLock(definitions: SerializedBlock[], migrations: string[] = []): void {
  mkdirSync(join(root, 'schemas'), { recursive: true })
  writeFileSync(join(root, BLOCK_LOCK_FILE), renderBlockLock(blockLockOf(definitions, migrations)))
}

function apply(
  mode: 'build' | 'prepare' | 'dev',
  definitions: SerializedBlock[],
  env: Record<string, string> = {},
): void {
  applyBlockLock({
    rootDir: root,
    migrationsDir: join(root, 'migrations'),
    definitions: () => definitions,
    mode,
    env,
    log: (line) => lines.push(line),
  })
}

describe('applying the block lock in a nuxt run', () => {
  it('does nothing without a lock file, in every mode, and creates none by itself', () => {
    for (const mode of ['build', 'prepare', 'dev'] as const) apply(mode, [hero])
    expect(lines).toEqual([])
    expect(existsSync(join(root, BLOCK_LOCK_FILE))).toBe(false)
  })

  it('does not scan the blocks without a lock file', () => {
    applyBlockLock({
      rootDir: root,
      migrationsDir: join(root, 'migrations'),
      definitions: () => {
        throw new Error('scanned')
      },
      mode: 'build',
      env: {},
      log: () => undefined,
    })
  })

  it('builds on when the blocks match the lock', () => {
    writeLock([hero, teaser])
    apply('build', [hero, teaser])
    expect(lines).toEqual([])
  })

  it('aborts the build with the changed blocks and the way to release them', () => {
    writeLock([hero, teaser])
    expect(() => apply('build', [hero])).toThrow(
      /block "teaser" was removed[\s\S]*KESTREL_BLOCKS_LOCK=release nuxt build/,
    )
  })

  it.each(['prepare', 'dev'] as const)('only warns in %s', (mode) => {
    writeLock([hero, teaser])
    apply(mode, [hero])
    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain('block "teaser" was removed')
  })

  it('does not abort when a migration file the lock does not know exists, and says the lock is behind', () => {
    writeLock([hero, teaser])
    mkdirSync(join(root, 'migrations'))
    writeFileSync(join(root, 'migrations', '2026-02-01-drop-teaser.ts'), 'export default {};\n')
    apply('build', [hero])
    expect(lines.join('\n')).toMatch(/2026-02-01-drop-teaser\.ts[\s\S]*release/)
    expect(readFileSync(join(root, BLOCK_LOCK_FILE), 'utf8')).toBe(renderBlockLock(blockLockOf([hero, teaser], [])))
  })

  it('rewrites the lock on release, prints the diff and lets the next build pass', () => {
    writeLock([hero, teaser])
    apply('build', [hero], { [BLOCK_LOCK_RELEASE_VARIABLE]: 'release' })
    expect(lines.join('\n')).toContain('- block "teaser"')
    expect(readFileSync(join(root, BLOCK_LOCK_FILE), 'utf8')).toBe(renderBlockLock(blockLockOf([hero], [])))
    lines = []
    expect(() => apply('build', [hero])).not.toThrow()
    expect(lines).toEqual([])
  })

  it('creates the lock on release when there is none', () => {
    apply('build', [hero], { [BLOCK_LOCK_RELEASE_VARIABLE]: 'release' })
    expect(readFileSync(join(root, BLOCK_LOCK_FILE), 'utf8')).toBe(renderBlockLock(blockLockOf([hero], [])))
    expect(lines.join('\n')).toContain('+ block "hero"')
  })

  it.each(['prepare', 'dev'] as const)('does not release in %s', (mode) => {
    apply(mode, [hero], { [BLOCK_LOCK_RELEASE_VARIABLE]: 'release' })
    expect(existsSync(join(root, BLOCK_LOCK_FILE))).toBe(false)
  })

  it('does not release in the dev server and ignores any other value of the variable', () => {
    writeLock([hero, teaser])
    apply('dev', [hero], { [BLOCK_LOCK_RELEASE_VARIABLE]: 'release' })
    expect(readFileSync(join(root, BLOCK_LOCK_FILE), 'utf8')).toBe(renderBlockLock(blockLockOf([hero, teaser], [])))
    expect(() => apply('build', [hero], { [BLOCK_LOCK_RELEASE_VARIABLE]: 'yes' })).toThrow()
  })
})

describe('checking the block lock without a nuxt run', () => {
  const check = (definitions: SerializedBlock[]) =>
    blockLockState({ rootDir: root, migrationsDir: join(root, 'migrations'), definitions: () => definitions })

  it('answers nothing without a lock file or while the blocks match it', () => {
    expect(check([hero])).toBeUndefined()
    writeLock([hero, teaser])
    expect(check([hero, teaser])).toBeUndefined()
  })

  it('answers the message of a violation as an error, which names the changed block and the release', () => {
    writeLock([hero, teaser])
    const state = check([hero])
    expect(state?.severity).toBe('error')
    expect(state?.message).toMatch(/block "teaser" was removed[\s\S]*KESTREL_BLOCKS_LOCK=release/)
  })

  it('names the migrations directory the project configures in the warning', () => {
    writeLock([hero, teaser])
    mkdirSync(join(root, 'db', 'changes'), { recursive: true })
    writeFileSync(join(root, 'db', 'changes', '2026-02-01-drop-teaser.ts'), 'export default {};\n')
    const state = blockLockState({
      rootDir: root,
      migrationsDir: join(root, 'db', 'changes'),
      definitions: () => [hero],
    })
    expect(state?.message).toContain('2026-02-01-drop-teaser.ts in db/changes/ is newer')
  })

  it('answers a warning that the lock is behind for a violation a newer migration file lifts', () => {
    writeLock([hero, teaser])
    mkdirSync(join(root, 'migrations'))
    writeFileSync(join(root, 'migrations', '2026-02-01-drop-teaser.ts'), 'export default {};\n')
    const state = check([hero])
    expect(state?.severity).toBe('warning')
    expect(state?.message).toContain('2026-02-01-drop-teaser.ts')
  })
})
