import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  compareInputFields,
  inputFieldReport,
  type InputObservation,
  type KnownDifference,
} from '@michaelthielemann/kestrel-contracts/testing/inputFields'
import { expect } from '@playwright/test'
import { REPO_ROOT } from '../support/env.ts'

const STATEMENTS = [
  'Compared is what an editor enters with what the request to the server holds, read at the network.',
  'The outcome says what happens today. It does not say which outcome is right.',
]

const GAPS = [
  {
    reason: 'no entry of this kind is made',
    items: [
      'the field types a website registers itself',
      'input methods that compose characters',
      'dictation',
      'text dropped with the mouse',
    ],
  },
  {
    reason: 'the browser of the test has a clipboard of its own',
    items: ['what the clipboard of the operating system does to a text'],
  },
  { reason: 'the test runs in Chromium', items: ['other browsers'] },
  { reason: 'no check notices a new one', items: ['options of a field that are only on or off'] },
]

/** What a table with a reason for each name leaves out, as the report lists it. */
export function gapsOf(reasons: ReadonlyArray<readonly [name: string, reason: string]>): typeof GAPS {
  return [...new Set(reasons.map(([, reason]) => reason))].map((reason) => ({
    reason,
    items: [...new Set(reasons.filter(([, other]) => other === reason).map(([name]) => name))],
  }))
}

/** Compares the observations with the expected values and the known differences, writes the report, and fails on every finding. */
export function reportInputs(
  part: string,
  observations: readonly InputObservation[],
  known: readonly KnownDifference[],
  gaps: typeof GAPS = [],
): void {
  const build = (seen: readonly InputObservation[]): string => {
    const fields = [...new Map(seen.map(({ field }) => [field.id, field])).values()]
    return inputFieldReport({
      title: `Inputs of the admin: ${part}`,
      statements: STATEMENTS,
      fields,
      observations: seen,
      findings: compareInputFields(seen, known),
      known,
      limits: [],
      gaps: [...GAPS, ...gaps],
    })
  }
  const report = build(observations)
  expect(build([...observations].reverse()), 'the report depends on the order of the run').toBe(report)
  const folder = join(REPO_ROOT, 'e2e', 'test-results')
  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, `inputs-${part}.txt`), report)
  expect(
    compareInputFields(observations, known).map(({ problem, message }) => `${problem}: ${message}`),
    `see e2e/test-results/inputs-${part}.txt`,
  ).toEqual([])
}
