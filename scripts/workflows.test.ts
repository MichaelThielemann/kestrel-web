import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const WORKFLOWS = join(ROOT, '.github', 'workflows')

function workflow(name: string): string {
  return readFileSync(join(WORKFLOWS, name), 'utf8')
}

function indentOf(line: string): number {
  return line.length - line.trimStart().length
}

function block(lines: readonly string[], start: number): string[] {
  const indent = indentOf(lines[start] ?? '')
  const out: string[] = []
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i] ?? ''
    if (line.trim() !== '' && indentOf(line) <= indent) break
    out.push(line)
  }
  return out
}

function jobs(source: string): Map<string, string[]> {
  const lines = source.split('\n')
  const start = lines.findIndex((line) => line === 'jobs:')
  const result = new Map<string, string[]>()
  if (start === -1) return result
  for (let i = start + 1; i < lines.length; i++) {
    const match = /^ {2}([\w-]+):\s*$/.exec(lines[i] ?? '')
    if (match?.[1] !== undefined) result.set(match[1], block(lines, i))
  }
  return result
}

function topLevel(source: string, key: string): string[] | undefined {
  const lines = source.split('\n')
  const start = lines.findIndex((line) => line.startsWith(`${key}:`))
  if (start === -1) return undefined
  const inline = (lines[start] ?? '').slice(key.length + 1).trim()
  return inline === '' ? block(lines, start) : [inline]
}

function job(source: string, name: string): string {
  const lines = jobs(source).get(name)
  if (lines === undefined) throw new Error(`no job "${name}"`)
  return lines.join('\n')
}

describe('the release workflow', () => {
  const release = workflow('release.yml')

  it('grants no permission at the top level', () => {
    expect(topLevel(release, 'permissions')).toEqual(['{}'])
  })

  it('builds, tests and packs in a job that cannot mint an id token', () => {
    const build = job(release, 'build')
    expect(build).toMatch(/permissions:\n\s+contents: read\n/)
    expect(build).not.toContain('id-token')
    expect(build).toContain('pnpm install --frozen-lockfile')
    expect(build).toContain('node scripts/release.mjs plan')
    expect(build).toMatch(/actions\/upload-artifact@[0-9a-f]{40}/)
  })

  it('publishes in a job that needs the build, runs in the release environment, and is the only one with id-token: write', () => {
    const names = [...jobs(release).keys()]
    expect(names.filter((name) => job(release, name).includes('id-token: write'))).toEqual(['publish'])
    const publish = job(release, 'publish')
    expect(publish).toMatch(/needs: \[build, scaffold\]\n/)
    expect(publish).toMatch(/environment: release\n/)
    expect(publish).toMatch(/permissions:\n\s+contents: read\n\s+id-token: write\n/)
    expect(publish).toMatch(/actions\/download-artifact@[0-9a-f]{40}/)
    expect(publish).toContain('node scripts/release.mjs publish')
  })

  it('smoke-tests the packed layer in a job of its own, before the build, without an id token', () => {
    const smoke = job(release, 'smoke')
    expect(smoke).toMatch(/permissions:\n\s+contents: read\n/)
    expect(smoke).not.toContain('id-token')
    expect(smoke).toContain('pnpm install --frozen-lockfile')
    expect(smoke).toContain('./scripts/smoke-consumer.sh')
    expect(smoke).toMatch(/timeout-minutes: 30\n/)
    expect(job(release, 'build')).toMatch(/needs: \[gate, smoke\]\n/)
    expect(job(release, 'publish')).toMatch(/needs: \[build, scaffold\]\n/)
  })

  it('scaffolds a project from the current template in a job of its own that the publish waits for, without an id token, a cache or an artifact', () => {
    const scaffold = job(release, 'scaffold')
    expect(scaffold).toMatch(/needs: gate\n/)
    expect(scaffold).toMatch(/permissions:\n\s+contents: read\n/)
    expect(scaffold).not.toContain('id-token')
    expect(scaffold).not.toMatch(/^\s+cache:|actions\/cache|upload-artifact/m)
    expect(scaffold).toContain('pnpm install --frozen-lockfile')
    expect(scaffold.indexOf('pnpm build:packages')).toBeGreaterThan(scaffold.indexOf('pnpm install --frozen-lockfile'))
    expect(scaffold).toMatch(
      /run: pnpm exec vitest run packages\/create-kestrel\/scaffold\.e2e\.test\.ts\n\s+env:\n\s+KESTREL_CREATE_E2E: "1"\s*$/,
    )
    expect(scaffold).toMatch(/timeout-minutes: 40\n/)
    expect(job(release, 'build')).not.toContain('KESTREL_CREATE_E2E')
    expect(job(release, 'build')).not.toMatch(/needs:.*scaffold/)
  })

  it('waits for the ci workflow of the tagged commit in a job before the build, without an id token or a checkout token', () => {
    const gate = job(release, 'gate')
    expect(gate).toMatch(/permissions:\n\s+contents: read\n\s+actions: read\n/)
    expect(gate).not.toContain('id-token')
    expect(gate).not.toMatch(/pnpm|npm /)
    expect(gate).toContain('node scripts/wait-for-ci.mjs')
    expect(gate).toMatch(/GITHUB_TOKEN: \$\{\{ secrets\.GITHUB_TOKEN \}\}/)
    expect(gate).toMatch(/timeout-minutes: 100\n/)
    expect(job(release, 'build')).toMatch(/needs: \[gate, smoke\]\n/)
    expect(job(release, 'publish')).toMatch(/needs: \[build, scaffold\]\n/)
  })

  it('installs no dependency in the publish job', () => {
    const publish = job(release, 'publish')
    expect(publish).not.toMatch(
      /pnpm (?:install|i|add)\b|npm (?:install|ci|i)\b|yarn install|pnpm run|pnpm (?:lint|test|build)/,
    )
  })

  it('restores no package manager cache anywhere in the release path', () => {
    expect(release).not.toMatch(/^\s+cache:/m)
    expect(release).not.toContain('actions/cache')
  })

  it('checks out without persisting the token', () => {
    for (const name of jobs(release).keys())
      expect(job(release, name), name).toMatch(
        /actions\/checkout@[0-9a-f]{40}.*\n\s+with:\n\s+persist-credentials: false/,
      )
  })
})

describe('the ci workflow', () => {
  const ci = workflow('ci.yml')

  it('grants no permission at the top level and read-only contents to its job', () => {
    expect(topLevel(ci, 'permissions')).toEqual(['{}'])
    for (const name of jobs(ci).keys()) expect(job(ci, name), name).toMatch(/permissions:\n\s+contents: read\n/)
  })

  it('runs on pushes to main and to release lines, on pull requests and on demand', () => {
    expect(topLevel(ci, 'on')).toEqual([
      '  push:',
      "    branches: [main, 'v[0-9]*', 'hotfix/**']",
      '  pull_request:',
      '  workflow_dispatch:',
    ])
  })

  it('runs the e2e job on Node 22 and 24, each leg reporting on its own', () => {
    const matrixJob = job(ci, 'e2e')
    expect(matrixJob).toMatch(/strategy:\n\s+fail-fast: false\n\s+matrix:\n\s+node: \[22, 24\]\n/)
    expect(matrixJob).toMatch(/node-version: \$\{\{ matrix\.node \}\}\n/)
    expect(matrixJob).toMatch(/name: e2e-results-node\$\{\{ matrix\.node \}\}\n/)
  })

  it('runs the delivery-dependent specs a second time against a server with the events queue, after the main run has built the playground', () => {
    const matrixJob = job(ci, 'e2e')
    expect(matrixJob).toMatch(/- run: pnpm test:e2e\n\s+- run: pnpm test:e2e:queue\n/)
  })

  it('runs the input specs in a job of their own, one leg per part, so that each part has a spec file and every spec file a part', () => {
    const inputs = job(ci, 'inputs')
    expect(inputs).toMatch(/strategy:\n\s+fail-fast: false\n\s+matrix:\n\s+part: \[fields, forms\]\n/)
    expect(inputs).toMatch(/- run: pnpm test:e2e:inputs specs\/inputs\/\$\{\{ matrix\.part \}\}\n/)
    expect(readFileSync(join(ROOT, 'package.json'), 'utf8')).toMatch(/"test:e2e:inputs": "[^"]* --project=inputs"/)
    const specs = readdirSync(join(ROOT, 'e2e', 'specs', 'inputs'))
    for (const part of ['fields', 'forms']) expect(specs, part).toContain(`${part}.spec.ts`)
    expect(specs.filter((file) => !/^(?:fields|forms)/.test(file))).toEqual([])
  })

  it('names a Playwright project with an equals sign, so that a spec file after the script is not taken for another project', () => {
    for (const file of ['package.json', 'e2e/populated.ts', 'e2e/queue.ts', 'e2e/support/container.ts']) {
      const source = readFileSync(join(ROOT, file), 'utf8')
      expect(source, file).toContain('--project=')
      expect(source, file).not.toMatch(/--project(?!=)/)
    }
  })

  it('builds the playground and then the packages in the verify job, so a type error in a package fails the pull request', () => {
    const verify = job(ci, 'verify')
    expect(verify).toMatch(/- run: pnpm build\n\s+- run: pnpm build:packages\s*$/)
    expect(verify.indexOf('pnpm build:packages')).toBeGreaterThan(verify.indexOf('pnpm test'))
  })

  it('checks out without persisting the token', () => {
    for (const name of jobs(ci).keys())
      expect(job(ci, name), name).toMatch(/actions\/checkout@[0-9a-f]{40}.*\n\s+with:\n\s+persist-credentials: false/)
  })
})

describe('the kestrel-ref workflow', () => {
  const kestrelRef = workflow('kestrel-ref.yml')
  const source = job(kestrelRef, 'kestrel-ref')

  it('starts only by hand with a required kestrel ref and publishes nothing, so no ci run of a commit can depend on it', () => {
    expect(topLevel(kestrelRef, 'on')).toEqual([
      '  workflow_dispatch:',
      '    inputs:',
      '      kestrel_ref:',
      '        description: Branch, tag or commit of the kestrel repository whose packages replace the registry ones',
      '        required: true',
      '        type: string',
    ])
    expect(kestrelRef).not.toMatch(
      /^\s+(?:push|pull_request|schedule|workflow_run):|id-token|release\.mjs|pnpm publish|npm publish|environment:|continue-on-error/m,
    )
    expect(workflow('ci.yml')).not.toContain('kestrel_ref')
  })

  it('grants no permission at the top level, reads the contents only and hands the ref to nothing but the checkout', () => {
    expect(topLevel(kestrelRef, 'permissions')).toEqual(['{}'])
    expect(source).toMatch(/permissions:\n\s+contents: read\n/)
    expect([...kestrelRef.matchAll(/\$\{\{\s*inputs\.kestrel_ref\s*\}\}/g)]).toHaveLength(1)
    expect(source).toMatch(
      /repository: MichaelThielemann\/kestrel\n\s+ref: \$\{\{ inputs\.kestrel_ref \}\}\n\s+path: kestrel\n/,
    )
  })

  it('checks out both repositories without a token, side by side, and restores no cache', () => {
    const checkouts = [
      ...source.matchAll(/actions\/checkout@[0-9a-f]{40}.*\n\s+with:\n\s+persist-credentials: false\n/g),
    ]
    expect(checkouts).toHaveLength(2)
    expect(source).toMatch(/path: web\n/)
    expect(source).not.toMatch(/^\s+cache:|actions\/cache|upload-artifact|id-token/m)
    expect(source).toMatch(/package_json_file: web\/package\.json\n/)
  })

  it('builds and packs kestrel, points the web copy at the tarballs, installs without the lockfile and runs lint, typecheck, test and both builds', () => {
    const order = [
      'pnpm install --frozen-lockfile',
      'pnpm build\n',
      'pnpm pack --pack-destination "$RUNNER_TEMP/kestrel-tarballs"',
      'node scripts/kestrel-tarballs.mjs "$RUNNER_TEMP/kestrel-tarballs"',
      'pnpm install --no-frozen-lockfile',
      'pnpm generate:api-types',
      'pnpm lint',
      'pnpm typecheck',
      'pnpm test',
      'pnpm build\n',
      'pnpm build:packages',
    ]
    let from = 0
    for (const needle of order) {
      const at = source.indexOf(needle, from)
      expect(at, needle).toBeGreaterThanOrEqual(from)
      from = at + needle.length
    }
    expect(source).toMatch(/KESTREL_MINIMAL_DIR: \$\{\{ github\.workspace \}\}\/kestrel\/examples\/minimal/)
    expect(source).toMatch(/timeout-minutes: 60\n/)
  })
})

describe('the reference checkout of the workflows that run the tests', () => {
  const runners: Array<[string, string]> = [
    ['ci.yml', 'verify'],
    ['release.yml', 'build'],
  ]

  it.each(runners)(
    '%s checks out the manifest of examples/minimal at the tag of the installed core release into a folder outside the linted and tested paths, before lint and test',
    (file, name) => {
      const source = job(workflow(file), name)
      expect(source).toMatch(
        /- id: kestrel\n\s+run: echo "version=.*node_modules\/@michaelthielemann\/kestrel\/package\.json.*" >> "\$GITHUB_OUTPUT"\n/,
      )
      expect(source).toMatch(
        /actions\/checkout@[0-9a-f]{40}.*\n\s+with:\n\s+repository: MichaelThielemann\/kestrel\n\s+ref: v\$\{\{ steps\.kestrel\.outputs\.version \}\}\n\s+path: \.kestrel-reference\n\s+sparse-checkout: examples\/minimal\/manifest\.json\n\s+sparse-checkout-cone-mode: false\n\s+persist-credentials: false\n/,
      )
      expect(source).toMatch(
        /- run: pnpm test\n\s+env:\n\s+KESTREL_MINIMAL_DIR: \.kestrel-reference\/examples\/minimal\n/,
      )
      expect(source.indexOf('repository: MichaelThielemann/kestrel')).toBeLessThan(source.indexOf('pnpm lint'))
      expect(source.indexOf('pnpm install --frozen-lockfile')).toBeLessThan(source.indexOf('- id: kestrel'))
    },
  )
})

describe('nginx in the workflows that run the tests', () => {
  it.each([
    ['ci.yml', 'verify'],
    ['release.yml', 'build'],
    ['kestrel-ref.yml', undefined],
  ] as const)('%s names its version, or installs it, before the tests', (file, name) => {
    const source = name === undefined ? workflow(file) : job(workflow(file), name)
    const at = source.indexOf('- run: nginx -v || (sudo apt-get update && sudo apt-get install --yes nginx)\n')
    expect(at).toBeGreaterThan(-1)
    expect(at).toBeLessThan(source.indexOf('run: pnpm test\n'))
  })
})

describe('the static export job of the ci workflow', () => {
  const exportJob = job(workflow('ci.yml'), 'static-export')

  it('builds the playground from the source tree and runs the export suite on a playground built from the source tree', () => {
    expect(exportJob).toMatch(/runs-on: ubuntu-latest/)
    expect(exportJob).toMatch(/timeout-minutes: 40\n/)
    expect(exportJob).toMatch(
      /- run: pnpm vitest run layers\/public\/static-export\.e2e\.test\.ts\n\s+env:\n\s+KESTREL_STATIC_E2E: "1"/,
    )
    expect(exportJob).toContain('pnpm install --frozen-lockfile')
  })
})

describe('the smoke workflow', () => {
  const smoke = workflow('smoke.yml')

  it('starts only by hand and publishes nothing', () => {
    expect(smoke).toMatch(/^on:\n {2}workflow_dispatch:\n(?! {2}\S)/m)
    expect(smoke).not.toMatch(/^\s+(?:push|pull_request|schedule|workflow_run):/m)
    expect(smoke).not.toContain('id-token')
    expect(smoke).not.toMatch(/release\.mjs|pnpm publish|npm publish|environment:/)
  })

  it('grants no permission at the top level, reads the contents only and keeps no token', () => {
    expect(topLevel(smoke, 'permissions')).toEqual(['{}'])
    for (const name of jobs(smoke).keys()) {
      expect(job(smoke, name), name).toMatch(/permissions:\n\s+contents: read\n/)
      expect(job(smoke, name), name).toMatch(
        /actions\/checkout@[0-9a-f]{40}.*\n\s+with:\n\s+persist-credentials: false/,
      )
    }
    expect(job(smoke, 'smoke')).toContain('./scripts/smoke-consumer.sh')
    expect(job(smoke, 'smoke')).toMatch(/timeout-minutes: 30\n/)
  })
})

describe('the scaffold workflow', () => {
  const scaffold = workflow('scaffold.yml')

  it('runs every night and on demand, and on no push or pull request', () => {
    expect(topLevel(scaffold, 'on')).toEqual(['  schedule:', '    - cron: "17 3 * * *"', '  workflow_dispatch:'])
  })

  it('grants no permission at the top level, reads the contents only, keeps no token and publishes nothing', () => {
    expect(topLevel(scaffold, 'permissions')).toEqual(['{}'])
    expect(scaffold).not.toMatch(
      /id-token|release\.mjs|pnpm publish|npm publish|environment:|^\s+cache:|actions\/cache/m,
    )
    for (const name of jobs(scaffold).keys()) {
      expect(job(scaffold, name), name).toMatch(/permissions:\n\s+contents: read\n/)
      expect(job(scaffold, name), name).toMatch(
        /actions\/checkout@[0-9a-f]{40}.*\n\s+with:\n\s+persist-credentials: false/,
      )
    }
  })

  it('builds the packages and runs the scaffold end-to-end test with its switch set', () => {
    const source = job(scaffold, 'scaffold')
    expect(source).toContain('pnpm install --frozen-lockfile')
    expect(source.indexOf('pnpm build:packages')).toBeGreaterThan(source.indexOf('pnpm install --frozen-lockfile'))
    expect(source).toMatch(
      /run: pnpm exec vitest run packages\/create-kestrel\/scaffold\.e2e\.test\.ts\n\s+env:\n\s+KESTREL_CREATE_E2E: "1"\s*$/,
    )
    expect(source).toMatch(/timeout-minutes: 40\n/)
  })
})

describe('every workflow', () => {
  const files = readdirSync(WORKFLOWS).filter((name) => /\.ya?ml$/.test(name))

  it('pins every action to a full commit sha', () => {
    for (const file of files) {
      for (const match of workflow(file).matchAll(/uses:\s*(\S+)/g))
        expect(match[1], `${file}: ${match[1]}`).toMatch(/^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/)
    }
  })

  it('takes pnpm from the packageManager field, which pins the version and its hash', () => {
    const manifest: unknown = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
    const packageManager: unknown =
      typeof manifest === 'object' && manifest !== null ? Reflect.get(manifest, 'packageManager') : undefined
    expect(packageManager).toMatch(/^pnpm@\d+\.\d+\.\d+\+sha512\.[0-9a-f]{128}$/)
    for (const file of files) {
      const lines = workflow(file).split('\n')
      lines.forEach((line, i) => {
        if (!line.includes('pnpm/action-setup@')) return
        const next = lines[i + 1] ?? ''
        expect(
          next.trim().startsWith('with:') && /version:/.test(lines[i + 2] ?? ''),
          `${file}: pnpm/action-setup sets a version`,
        ).toBe(false)
      })
    }
  })
})
