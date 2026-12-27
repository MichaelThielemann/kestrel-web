import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, relative } from 'node:path'
import type { SerializedBlock } from '../../app/types/kestrel'
import { listMigrationFiles } from '../migrations/scan'
import { BLOCK_LOCK_FILE, BLOCK_LOCK_RELEASE_VARIABLE, evaluateBlockLock } from './lock'

export interface ApplyLockInput {
  rootDir: string
  migrationsDir: string
  /** Read only when the project has a lock file or asks for one, since it scans every block. */
  definitions: () => readonly SerializedBlock[]
  /** `build` aborts on a violation, `prepare` and `dev` only warn; the release works in `build` only. */
  mode: 'build' | 'prepare' | 'dev'
  env: Readonly<Record<string, string | undefined>>
  log: (line: string) => void
}

function readIfPresent(path: string): string | undefined {
  try {
    return readFileSync(path, 'utf8')
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return undefined
    throw error
  }
}

function behindMessage(migrations: readonly string[], dir: string): string {
  return `${BLOCK_LOCK_FILE} is behind the blocks, but ${migrations.join(', ')} in ${dir}/ is newer than the lock; run ${BLOCK_LOCK_RELEASE_VARIABLE}=release nuxt build once the migration is applied to record the current blocks.`
}

/**
 * Compares the block schema with the project's lock file, when it has one: a violation aborts `nuxt build` with an
 * error and is a warning in `nuxt prepare` and in the dev server; `KESTREL_BLOCKS_LOCK=release` rewrites (or creates)
 * the lock file in `nuxt build` and logs the diff.
 */
export function applyBlockLock(input: ApplyLockInput): void {
  const path = join(input.rootDir, BLOCK_LOCK_FILE)
  const lockText = readIfPresent(path)
  const release = input.mode === 'build' && input.env[BLOCK_LOCK_RELEASE_VARIABLE] === 'release'
  if (lockText === undefined && !release) return
  const outcome = evaluateBlockLock({
    lockText,
    definitions: input.definitions(),
    migrationFiles: listMigrationFiles(input.migrationsDir).map((file) => basename(file)),
    release,
  })
  switch (outcome.status) {
    case 'absent':
    case 'unchanged':
      return
    case 'released':
      mkdirSync(dirname(path), { recursive: true })
      writeFileSync(path, outcome.text)
      input.log(
        [
          `${outcome.created ? 'Created' : 'Rewrote'} ${BLOCK_LOCK_FILE}:`,
          ...outcome.diff.map((line) => `  ${line}`),
        ].join('\n'),
      )
      return
    case 'migrated':
      input.log(behindMessage(outcome.migrations, relative(input.rootDir, input.migrationsDir)))
      return
    case 'violated':
      if (input.mode === 'build') throw new Error(outcome.message)
      input.log(outcome.message)
  }
}

/** How the block schema stands against the project's lock file without a nuxt run: an `error` for a violation, a `warning` when only a newer migration file holds the lock up; `undefined` with no lock file or while they match. Reads only, whatever the release variable says. */
export function blockLockState(
  input: Pick<ApplyLockInput, 'rootDir' | 'migrationsDir' | 'definitions'>,
): { severity: 'error' | 'warning'; message: string } | undefined {
  const lockText = readIfPresent(join(input.rootDir, BLOCK_LOCK_FILE))
  if (lockText === undefined) return undefined
  const outcome = evaluateBlockLock({
    lockText,
    definitions: input.definitions(),
    migrationFiles: listMigrationFiles(input.migrationsDir).map((file) => basename(file)),
    release: false,
  })
  if (outcome.status === 'violated') return { severity: 'error', message: outcome.message }
  if (outcome.status === 'migrated')
    return {
      severity: 'warning',
      message: behindMessage(outcome.migrations, relative(input.rootDir, input.migrationsDir)),
    }
  return undefined
}
