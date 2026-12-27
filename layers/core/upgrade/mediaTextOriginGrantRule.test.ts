import { describe, expect, it } from 'vitest'
import type { LoadedProject, RuleContext } from '@michaelthielemann/kestrel-upgrade/plugin'
import { mediaTextOriginGrantRule } from './mediaTextOriginGrantRule'

const FILE = '/fake/kestrel.config.ts'
const AUTHZ = '@michaelthielemann/kestrel-authz-roles'

function contextFor(options: { grants?: Record<string, string[]>; anonymous?: string[] }): RuleContext {
  const authz = {
    roles: { admin: ['*'] },
    anonymous: options.anonymous ?? ['media.read'],
    ...(options.grants === undefined ? {} : { anonymousFields: options.grants }),
  }
  const modules = [{ use: AUTHZ, config: authz }]
  const project: LoadedProject = {
    input: { config: { modules, triggers: [], http: null }, modules: {}, pipelines: [] },
    kind: 'kestrel-web',
    configFile: FILE,
    moduleFiles: new Map(),
    pipelineFiles: [],
    data: { presetProblems: [], presetOptions: { modules, features: [] } },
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

describe('preset/media-text-origin-grant', () => {
  it('warns when a media grant of its own keeps the texts for visitors but not their origin', async () => {
    const findings = await mediaTextOriginGrantRule.check(
      contextFor({ grants: { media: ['id', 'path', 'alt', 'title', 'description'] } }),
    )
    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({
      rule: 'preset/media-text-origin-grant',
      severity: 'warning',
      fix: { kind: 'manual' },
      where: { module: AUTHZ, file: FILE },
    })
    expect(findings[0]?.message).toContain('alt, title, description')
    expect(findings[0]?.suggestion).toBe(
      'add "textOrigin.alt.kind", "textOrigin.title.kind", "textOrigin.description.kind" to roles.anonymousFields.media',
    )
  })

  it('names only the origins of the texts the grant keeps when it keeps some of them', async () => {
    const [finding] = await mediaTextOriginGrantRule.check(
      contextFor({ grants: { media: ['id', 'alt', 'description', 'textOrigin.alt'] } }),
    )
    expect(finding?.suggestion).toBe('add "textOrigin.description.kind" to roles.anonymousFields.media')
  })

  it('says nothing once every kept text has its origin, whole or per text', async () => {
    expect(
      await mediaTextOriginGrantRule.check(
        contextFor({ grants: { media: ['id', 'alt', 'title', 'description', 'textOrigin'] } }),
      ),
    ).toEqual([])
    expect(
      await mediaTextOriginGrantRule.check(contextFor({ grants: { media: ['id', 'alt', 'textOrigin.alt.kind'] } })),
    ).toEqual([])
  })

  it("says nothing without a media grant of the project's own, for a grant that keeps no text, or without anonymous media reads", async () => {
    expect(await mediaTextOriginGrantRule.check(contextFor({}))).toEqual([])
    expect(await mediaTextOriginGrantRule.check(contextFor({ grants: { media: ['id', 'path'] } }))).toEqual([])
    expect(
      await mediaTextOriginGrantRule.check(contextFor({ anonymous: [], grants: { media: ['id', 'alt'] } })),
    ).toEqual([])
  })
})
