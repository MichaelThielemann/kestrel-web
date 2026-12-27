import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { pipelineSteps } from '@michaelthielemann/kestrel/definePipeline'
import { describe, expect, it } from 'vitest'
import type { PresetEntry } from './index'

interface Alternative {
  steps: string[]
  until?: string
}

interface Deviation {
  reason: string
  preset: string[]
  references: Alternative[]
  converges?: boolean
}

interface Manifest {
  pipelines: Array<{ name: string; steps: Array<{ spec: string }> }>
}

const root = fileURLToPath(new URL('../../..', import.meta.url))
const candidates = [resolve(root, '../kestrel/examples/minimal'), resolve(root, '../../kestrel/examples/minimal')]
const dir =
  process.env.KESTREL_MINIMAL_DIR === undefined
    ? (candidates.find((candidate) => existsSync(resolve(candidate, 'manifest.json'))) ?? candidates[0]!)
    : resolve(process.env.KESTREL_MINIMAL_DIR)
const manifestPath = resolve(dir, 'manifest.json')
const present = existsSync(manifestPath)

function read<T>(path: string): T {
  return boundaryCast<T>(JSON.parse(readFileSync(path, 'utf-8')), 'json')
}

function same(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((step, index) => step === b[index])
}

function before(version: string, limit: string): boolean {
  const [core = '', prerelease] = version.split('-', 2)
  const a = core.split('.').map((part) => Number.parseInt(part, 10))
  const b = limit.split('.').map((part) => Number.parseInt(part, 10))
  for (let index = 0; index < Math.max(a.length, b.length); index++) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0)
    if (difference !== 0) return difference < 0
  }
  return prerelease !== undefined
}

function installedVersion(): string {
  return read<{ version: string }>(resolve(root, 'node_modules/@michaelthielemann/kestrel/package.json')).version
}

function findings(
  preset: Record<string, PresetEntry<string>[]>,
  reference: ReadonlyMap<string, string[]>,
  deviations: Readonly<Record<string, Deviation>>,
  installed: string,
): string[] {
  const found: string[] = []
  for (const [name, entries] of Object.entries(preset)) {
    const steps = reference.get(name)
    if (steps === undefined) continue
    const own = pipelineSteps(entries)
    const deviation = Object.hasOwn(deviations, name) ? deviations[name] : undefined
    if (deviation === undefined) {
      if (!same(own, steps))
        found.push(`${name}: not listed, preset ${JSON.stringify(own)} against reference ${JSON.stringify(steps)}`)
      continue
    }
    if (!same(own, deviation.preset))
      found.push(`${name}: the preset changed, now ${JSON.stringify(own)}, listed ${JSON.stringify(deviation.preset)}`)
    const live = deviation.references.filter(
      (alternative) => alternative.until === undefined || before(installed, alternative.until),
    )
    const expired = deviation.references.filter((alternative) => !live.includes(alternative))
    if (deviation.converges === true && live.length === 0) {
      found.push(
        `${name}: every listed alternative ended with ${expired.map((alternative) => alternative.until).join(', ')}, installed is ${installed} – remove the entry`,
      )
      continue
    }
    for (const alternative of expired)
      found.push(`${name}: the alternative until ${alternative.until} ended, installed is ${installed} – remove it`)
    const accepted =
      live.some((alternative) => same(alternative.steps, steps)) || (deviation.converges === true && same(own, steps))
    if (!accepted)
      found.push(
        `${name}: the reference is ${JSON.stringify(steps)}, listed ${JSON.stringify(live.map((alternative) => alternative.steps))}${deviation.converges === true ? " or the preset's steps" : ''}`,
      )
  }
  return found
}

const preset = read<{ pipelines: Record<string, PresetEntry<string>[]> }>(
  fileURLToPath(new URL('./__fixtures__/playground.json', import.meta.url)),
).pipelines
const deviations = read<Record<string, Deviation>>(
  fileURLToPath(new URL('./__fixtures__/minimal-differences.json', import.meta.url)),
)

describe("the preset's playground against examples/minimal of the installed core release", () => {
  it.runIf(Boolean(process.env.CI))("finds the reference instance's manifest in CI", () => {
    expect(present, `${manifestPath} is missing; check the reference checkout of the workflow`).toBe(true)
  })

  it.skipIf(!present)(`differs only as listed, in the steps listed (${manifestPath})`, () => {
    const reference = new Map(
      read<Manifest>(manifestPath).pipelines.map((pipeline) => [
        pipeline.name,
        pipeline.steps.map((step) => step.spec),
      ]),
    )
    expect(findings(preset, reference, deviations, installedVersion())).toEqual([])
  })

  it.skipIf(!present)(
    `reports a security step removed from a listed pipeline of the reference instance (${manifestPath})`,
    () => {
      const reference = new Map(
        read<Manifest>(manifestPath).pipelines.map((pipeline) => [
          pipeline.name,
          pipeline.steps.map((step) => step.spec),
        ]),
      )
      for (const [name, step] of [
        ['createUser', 'authz.require:users.manage'],
        ['createPage', 'authz.require:pages.write'],
        ['login', 'ratelimit.check:login'],
      ] as const) {
        const steps = reference.get(name)
        if (steps === undefined || !steps.includes(step)) continue
        const changed = new Map(reference).set(
          name,
          steps.filter((s) => s !== step),
        )
        expect(
          findings(preset, changed, deviations, installedVersion()).filter((line) => line.startsWith(`${name}:`)),
          `${name} without ${step}`,
        ).not.toEqual([])
      }
    },
  )

  it('reports a security step removed from a listed pipeline, an unlisted difference and a changed preset', () => {
    const full = [
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:users.manage',
      'authn.requireRecentAuth:300',
      'authn.createUser',
    ]
    const old = ['authn.requireUser', 'authz.requireRole', 'authz.require:users.manage', 'authn.createUser']
    const listed: Record<string, Deviation> = {
      createUser: { reason: 'r', preset: full, references: [{ steps: old, until: '6.1.0' }], converges: true },
    }
    const run = (own: string[], steps: string[], table: Record<string, Deviation> = listed, installed = '6.0.1') =>
      findings({ createUser: own }, new Map([['createUser', steps]]), table, installed)
    expect(run(full, full)).toEqual([])
    expect(run(full, old)).toEqual([])
    expect(
      run(
        full,
        full.filter((step) => step !== 'authz.require:users.manage'),
      ),
    ).not.toEqual([])
    expect(
      run(
        full,
        old.filter((step) => step !== 'authz.require:users.manage'),
      ),
    ).not.toEqual([])
    expect(run(full, full, {})).toEqual([])
    expect(run(full, old, {})).not.toEqual([])
    expect(run(old, old, listed)).not.toEqual([])
    expect(
      run(full, full, { createUser: { reason: 'r', preset: full, references: [{ steps: old, until: '6.1.0' }] } }),
    ).not.toEqual([])
  })

  it('accepts an alternative below its version and rejects it from that version on, and a converged entry from then on asks to be removed', () => {
    const full = ['authn.requireUser', 'authz.require:users.manage', 'authn.requireRecentAuth:300', 'authn.createUser']
    const old = ['authn.requireUser', 'authz.require:users.manage', 'authn.createUser']
    const converged: Record<string, Deviation> = {
      createUser: { reason: 'r', preset: full, references: [{ steps: old, until: '6.1.0' }], converges: true },
    }
    const permanent: Record<string, Deviation> = {
      createUser: { reason: 'r', preset: full, references: [{ steps: ['x'] }, { steps: old, until: '6.1.0' }] },
    }
    const run = (steps: string[], table: Record<string, Deviation>, installed: string) =>
      findings({ createUser: full }, new Map([['createUser', steps]]), table, installed)
    for (const installed of ['6.0.0', '6.0.1', '6.0.99', '6.1.0-rc.1', '6.1.0-0'])
      expect(run(old, converged, installed), installed).toEqual([])
    for (const installed of ['6.1.0', '6.1.3', '7.0.0', '7.0.0-rc.1']) {
      expect(run(old, converged, installed), installed).toHaveLength(1)
      expect(run(full, converged, installed)[0], installed).toContain('remove the entry')
      expect(
        run(old, permanent, installed).some((line) => line.includes('remove it')),
        installed,
      ).toBe(true)
      expect(
        run(['x'], permanent, installed).filter((line) => !line.includes('remove it')),
        installed,
      ).toEqual([])
    }
    expect(run(old, permanent, '6.0.1')).toEqual([])
  })
})
