import { describe, expect, it } from 'vitest'
import type { PipelineDefinition } from '@michaelthielemann/kestrel/definePipeline'
import type { LoadedProject, RuleContext } from '@michaelthielemann/kestrel-upgrade/plugin'
import { layerRules } from './rules'
import { writePreconditionRule } from './writePreconditionRule'

const FILE = '/fake/kestrel.config.ts'

function contextFor(pipelines: PipelineDefinition[], served: string[] = [], byEvent: string[] = []): RuleContext {
  const triggers = [
    ...served.map((pipeline) => ({ http: `PUT /${pipeline}`, pipeline })),
    ...byEvent.map((pipeline) => ({ event: 'notes.changed', pipeline })),
  ]
  const project: LoadedProject = {
    input: { config: { modules: [], triggers, http: null }, modules: {}, pipelines },
    kind: 'kestrel-web',
    configFile: FILE,
    moduleFiles: new Map(),
    pipelineFiles: [],
  }
  return {
    root: '/fake',
    scratch: '/fake',
    project,
    bootCheck: { errors: [], warnings: [], notChecked: [] },
    readFile: () => undefined,
    answers: new Map(),
  }
}

describe('preset/write-precondition', () => {
  it("is part of the layer's rules", () => {
    expect(layerRules).toContain(writePreconditionRule)
  })

  it('names every pipeline whose content write requires expectedUpdatedAt in one note, and leaves the others out', async () => {
    const findings = await writePreconditionRule.check(
      contextFor([
        {
          name: 'updatePage',
          steps: ['authn.requireUser', { atomic: ['content.update:pages?expectedUpdatedAt=required'] }],
        },
        { name: 'setSettings', steps: ['authn.requireUser', 'content.set:settings?expectedUpdatedAt=required'] },
        { name: 'setRedirects', steps: ['authn.requireUser', 'content.set:redirects'] },
      ]),
    )
    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({
      id: 'preset/write-precondition',
      severity: 'info',
      fix: { kind: 'none' },
      where: { file: FILE },
    })
    expect(findings[0]?.message).toMatch(/^setSettings, updatePage refuse a write without expectedUpdatedAt/)
    expect(findings[0]?.suggestion).toContain('lastWriteWins')
  })

  it('names a pipeline that refuses a text of a media item without the version, with what a client has to send', async () => {
    const findings = await writePreconditionRule.check(
      contextFor(
        [{ name: 'updateMedia', steps: ['authn.requireUser', 'media.expectTexts', 'media.update'] }],
        ['updateMedia'],
      ),
    )
    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({
      id: 'preset/write-precondition:media',
      severity: 'info',
      fix: { kind: 'none' },
      where: { file: FILE },
    })
    expect(findings[0]?.message).toMatch(
      /^updateMedia refuses a change of the alt text, title or description of a file without expectedUpdatedAt/,
    )
    expect(findings[0]?.suggestion).toContain('"media" in lastWriteWins')
  })

  it('warns about a pipeline served over HTTP that writes a media item without media.expectTexts, and not about an import', async () => {
    const findings = await writePreconditionRule.check(
      contextFor(
        [
          { name: 'saveCaption', steps: ['authn.requireUser', 'media.update'] },
          { name: 'importCaptions', steps: ['media.update'] },
        ],
        ['saveCaption'],
      ),
    )
    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({ id: 'preset/write-precondition:media-open', severity: 'warning' })
    expect(findings[0]?.message).toMatch(/^saveCaption writes/)
    expect(findings[0]?.suggestion).toContain('media.expectTexts')
  })

  it('names a pipeline that refuses a framing without the version, with what a client has to send', async () => {
    const findings = await writePreconditionRule.check(
      contextFor(
        [{ name: 'setMediaFraming', steps: ['authn.requireUser', 'images.expectFraming', 'images.setFraming'] }],
        ['setMediaFraming'],
      ),
    )
    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({
      id: 'preset/write-precondition:framing',
      severity: 'info',
      fix: { kind: 'none' },
      where: { file: FILE },
    })
    expect(findings[0]?.message).toMatch(/^setMediaFraming refuses a focus or crop without expectedUpdatedAt/)
    expect(findings[0]?.suggestion).toContain('framing.updatedAt')
    expect(findings[0]?.suggestion).toContain('"media" in lastWriteWins')
  })

  it('warns about a pipeline served over HTTP that stores a framing without images.expectFraming, unless media is in lastWriteWins', async () => {
    const findings = await writePreconditionRule.check(
      contextFor(
        [
          { name: 'saveCrop', steps: ['authn.requireUser', 'images.setFraming'] },
          { name: 'importCrops', steps: ['images.setFraming'] },
        ],
        ['saveCrop'],
      ),
    )
    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({ id: 'preset/write-precondition:framing-open', severity: 'warning' })
    expect(findings[0]?.message).toMatch(/^saveCrop stores/)
    expect(findings[0]?.suggestion).toContain('images.expectFraming')
  })

  it('says nothing when no write requires it and none is served over HTTP', async () => {
    expect(
      await writePreconditionRule.check(contextFor([{ name: 'importRedirects', steps: ['content.set:redirects'] }])),
    ).toEqual([])
  })

  it('warns about a pipeline served over HTTP that writes without requiring it', async () => {
    const findings = await writePreconditionRule.check(
      contextFor(
        [
          { name: 'saveNote', steps: ['authn.requireUser', { atomic: ['content.update:notes'] }] },
          { name: 'importNotes', steps: ['content.set:notes'] },
        ],
        ['saveNote'],
      ),
    )
    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({
      id: 'preset/write-precondition:open',
      severity: 'warning',
      fix: { kind: 'none' },
    })
    expect(findings[0]?.message).toMatch(/^saveNote write content over HTTP without requiring expectedUpdatedAt/)
    expect(findings[0]?.suggestion).toContain('requirePrecondition()')
  })

  it('leaves out a pipeline served over HTTP that an event runs too, which never gets expectedUpdatedAt', async () => {
    expect(
      await writePreconditionRule.check(
        contextFor([{ name: 'saveNote', steps: ['content.update:notes'] }], ['saveNote'], ['saveNote']),
      ),
    ).toEqual([])
  })
})
