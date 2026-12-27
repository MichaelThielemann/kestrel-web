import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { REPO_ROOT } from './support/env.ts'

const built = existsSync(join(REPO_ROOT, 'playground', '.output', 'server', 'index.mjs'))
const run = spawnSync(
  'pnpm',
  [
    'exec',
    'playwright',
    'test',
    '--config',
    'e2e/playwright.config.ts',
    '--project=populated',
    ...process.argv.slice(2),
  ],
  { cwd: REPO_ROOT, stdio: 'inherit', env: { ...process.env, ...(built ? { KESTREL_E2E_SKIP_BUILD: '1' } : {}) } },
)
process.exit(run.status ?? 1)
