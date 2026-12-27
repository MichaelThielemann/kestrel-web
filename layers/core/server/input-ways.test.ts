import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { definePipeline, type PipelineDefinition } from '@michaelthielemann/kestrel/definePipeline'
import {
  compareInputFields,
  inputFieldReport,
  type InputObservation,
} from '@michaelthielemann/kestrel-contracts/testing/inputFields'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { tempDir } from '../../../test-setup/temp-dir.ts'
import { coverageOf, type Coverage } from './__fixtures__/input-ways/coverage'
import { knownDifferences } from './__fixtures__/input-ways/known-differences'
import { Survey } from './__fixtures__/input-ways/observe'
import { Site, TRANSLATED } from './__fixtures__/input-ways/site'
import { WAYS } from './__fixtures__/input-ways/ways'

const REPORT_DIR = 'input-ways-report'
const STATEMENTS = [
  'Every way into the content is sent the same values in a block, a row, an entry and a single entry, and the values one field holds afterwards are compared.',
  'A way that carries what is stored gets the values that creating or setting an entry took.',
  'A run without findings does not prove that the admin sends a value as an editor entered it, nor that accounts, files and redirects are treated alike.',
]
const ELSEWHERE = [
  {
    reason: 'ways the server of this test does not have',
    items: ['content migrations, which are code of a project', 'the command line'],
  },
  {
    reason: 'tests of their own',
    items: ['the limits after a restore from the trash', 'what the admin sends (pnpm test:e2e:inputs)'],
  },
]

const EMPTY_VALUES = ['missing', 'null']
const CHANGED_ALIKE = ['missing', 'empty']

function reportOf(observations: readonly InputObservation[], { gaps }: Coverage): string {
  const known = knownDifferences()
  const fields = [...new Map(observations.map(({ field }) => [field.id, field])).values()]
  return inputFieldReport({
    title: 'Ways into the content',
    statements: STATEMENTS,
    fields,
    observations,
    findings: compareInputFields(observations, known),
    known,
    limits: [],
    gaps: [...gaps, ...ELSEWHERE],
  })
}

describe('the ways into the content', () => {
  const survey = new Survey()
  const ran = new Set<string>()

  describe.each(['new', 'stored'] as const)('with a %s value', (takes) => {
    let site: Site

    beforeAll(async () => {
      site = await Site.start(tempDir('input-ways-'))
      site.kestrel.observe({
        runEnd: ({ pipeline, status }) => {
          if (status === 200) ran.add(pipeline)
        },
      })
    }, 60_000)
    afterAll(() => site.stop())

    const cases = WAYS.filter((way) => way.takes === takes).flatMap((way) =>
      way.places.map((place) => ({ way, place, name: way.name, at: place.name })),
    )
    it.each(cases)(
      '$name: $at',
      async ({ way, place }) => {
        await survey.observe(site, way, place)
      },
      300_000,
    )
  })

  it('answer every value without an error', () => {
    expect(survey.errors).toEqual([])
  })

  it('treat it alike in a block, a row and an entry, apart from the known differences', () => {
    const findings = compareInputFields(survey.observations, knownDifferences())
    expect(findings.map(({ problem, message }) => `${problem}: ${message}`)).toEqual([])
  })

  it('take a field without a value', () => {
    const refused = survey.observations.filter(
      ({ probe, outcome }) => EMPTY_VALUES.includes(probe.name) && outcome === 'refused',
    )
    expect(refused.map(({ field, probe }) => `${field.id}, ${probe.name}`)).toEqual([])
  })

  it('are all of those that carry the values of an entry, and the report names what is left out', async () => {
    const whole = await Site.start(tempDir('input-ways-'), { without: [] })
    const { pipelines } = whole.kestrel.describe()
    await whole.stop()

    const coverage = coverageOf(pipelines, ran)
    const report = reportOf(survey.observations, coverage)
    mkdirSync(REPORT_DIR, { recursive: true })
    writeFileSync(join(REPORT_DIR, 'report.txt'), report)

    expect(coverage).toMatchObject({ unclassified: [], unused: [], missed: [] })
    expect(reportOf(survey.observations.toReversed(), coverage)).toBe(report)
    expect(report).toContain('does not prove')
  }, 60_000)
})

function changed(
  pipelines: readonly PipelineDefinition[],
  name: string,
  change: (step: string) => string[],
): PipelineDefinition[] {
  if (!pipelines.some((pipeline) => pipeline.name === name)) throw new Error(`the site has no ${name}`)
  const steps = (entries: PipelineDefinition['steps']) =>
    entries.flatMap((entry) => (typeof entry === 'string' ? change(entry) : [{ atomic: entry.atomic.flatMap(change) }]))
  return pipelines.map((pipeline) =>
    pipeline.name === name ? definePipeline({ ...pipeline, steps: steps(pipeline.steps) }) : pipeline,
  )
}

describe('the survey', () => {
  const cleaned = (step: string): string[] =>
    step.startsWith('references.check') ? ['validate.sanitizeHtml:text', step] : [step]
  const unchecked = (step: string): string[] => (step.startsWith('validate.check:notes.time') ? [] : [step])

  const found = async (
    names: readonly string[],
    plant: (pipelines: PipelineDefinition[]) => PipelineDefinition[] = (pipelines) => pipelines,
  ): Promise<string> => {
    const survey = new Survey(['text', 'time'])
    const site = await Site.start(tempDir('input-ways-'), { pipelines: plant })
    try {
      for (const way of WAYS.filter(({ name }) => names.includes(name))) await survey.observe(site, way, TRANSLATED)
    } finally {
      await site.stop()
    }
    expect(survey.errors).toEqual([])
    return compareInputFields(survey.observations.filter(({ probe }) => !CHANGED_ALIKE.includes(probe.name)))
      .map(({ problem, message }) => `${problem}: ${message}`)
      .join('\n')
  }

  it('finds nothing where every way does the same', async () => {
    expect(await found(['created', 'updated', 'restored from a version'])).toBe('')
  }, 60_000)

  it.each([
    {
      what: 'changes a value',
      way: 'updated',
      pipelines: ['updateNotes'],
      change: cleaned,
      finding:
        'text, probe "script"\n    corrected: to "{sample}": translated entry text, updated\n    unchanged: translated entry text, created',
    },
    {
      what: 'changes a stored value',
      way: 'restored from a version',
      pipelines: ['restoreNotesRevision'],
      change: cleaned,
      finding:
        'text, probe "script"\n    corrected: to "{sample}": translated entry text, restored from a version\n    unchanged: translated entry text, created',
    },
    {
      what: 'does not check a value',
      way: 'saved as a working copy and applied',
      pipelines: ['saveNotesWorkingCopy', 'applyNotesWorkingCopy'],
      change: unchecked,
      finding:
        'time, probe "HTML"\n    refused: translated entry time, created\n    unchanged: translated entry time, saved as a working copy and applied',
    },
  ])(
    'finds a way that $what',
    async ({ way, pipelines: names, change, finding }) => {
      expect(
        await found(['created', way], (pipelines) =>
          names.reduce((all, name) => changed(all, name, change), pipelines),
        ),
      ).toContain(`difference: ${finding}`)
    },
    60_000,
  )

  it('names a pipeline that carries values and did not run', async () => {
    const copies = ['copyNotes', 'copyBlog']
    const site = await Site.start(tempDir('input-ways-'), {
      pipelines: (pipelines) => [
        ...pipelines,
        ...pipelines
          .filter(({ name }) => name === 'createNotes')
          .flatMap((pipeline) => copies.map((name) => definePipeline({ ...pipeline, name }))),
      ],
    })
    const { pipelines } = site.kestrel.describe()
    await site.stop()
    expect(
      coverageOf(pipelines, new Set(pipelines.map(({ name }) => name).filter((name) => !copies.includes(name)))).missed,
    ).toEqual(copies.toSorted())
  }, 60_000)
})
