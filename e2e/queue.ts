import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { REPO_ROOT } from './support/env.ts'

/** The specs whose result depends on how events reach the delivery: they run a second time against a server whose events go through the queue. */
export const QUEUE_SPECS = ['flows/index-files\\.spec', 'flows/mounts\\.spec', 'flows/export-removal\\.spec']

const built = existsSync(join(REPO_ROOT, 'playground', '.output', 'server', 'index.mjs'))
const run = spawnSync(
  'pnpm',
  [
    'exec',
    'playwright',
    'test',
    ...QUEUE_SPECS,
    '--config',
    'e2e/playwright.config.ts',
    '--project=flows',
    ...process.argv.slice(2),
  ],
  {
    cwd: REPO_ROOT,
    stdio: 'inherit',
    env: { ...process.env, KESTREL_E2E_EVENTS_QUEUE: '1', ...(built ? { KESTREL_E2E_SKIP_BUILD: '1' } : {}) },
  },
)
process.exit(run.status ?? 1)
