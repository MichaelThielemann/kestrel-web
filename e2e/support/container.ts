import { spawnSync } from 'node:child_process'
import { PORT, PUBLIC_DIR, REPO_ROOT } from './env.ts'

/** Builds the playground on the host the way every e2e run does; ends the process when the build fails. */
export function buildPlayground(): void {
  const build = spawnSync('pnpm', ['build'], {
    cwd: REPO_ROOT,
    stdio: ['ignore', 'ignore', 'inherit'],
    env: { ...process.env, NODE_ENV: 'production', KESTREL_E2E_PUBLIC_DIR: PUBLIC_DIR },
  })
  if (build.status !== 0) {
    console.error(`the playground build failed with status ${String(build.status)}`)
    process.exit(1)
  }
}

/** Runs the Playwright projects `projects` in `image` with the repository mounted at `/work`, passes `extra` environment variables and the remaining command line arguments, and ends the process with its exit status. */
export function runPlaywrightInContainer(
  image: string,
  projects: readonly string[],
  extraEnv: readonly string[] = [],
): never {
  const run = spawnSync(
    'podman',
    [
      'run',
      '--rm',
      '--network',
      'host',
      '--userns',
      'keep-id',
      '--security-opt',
      'label=disable',
      '-v',
      `${REPO_ROOT}:/work`,
      '-w',
      '/work',
      '-e',
      'HOME=/tmp',
      ...extraEnv.flatMap((entry) => ['-e', entry]),
      '-e',
      'KESTREL_E2E_SKIP_BUILD=1',
      '-e',
      `KESTREL_E2E_PORT=${String(PORT)}`,
      image,
      'node',
      'node_modules/@playwright/test/cli.js',
      'test',
      '--config',
      'e2e/playwright.config.ts',
      ...projects.map((project) => `--project=${project}`),
      ...process.argv.slice(2),
    ],
    { stdio: 'inherit' },
  )
  process.exit(run.status ?? 1)
}
