import { describe, expect, it } from 'vitest'
import type { PipelineDefinition } from '@michaelthielemann/kestrel/definePipeline'
import type { LoadedProject, RuleContext } from '@michaelthielemann/kestrel-upgrade/plugin'
import { definePreset } from '../pipelines'
import { layerRules } from './rules'
import { translationDeletePermissionRule } from './translationDeletePermissionRule'

const AUTHZ_ROLES = '@michaelthielemann/kestrel-authz-roles'
const FILE = '/fake/kestrel.config.ts'

function contextFor(roles: Record<string, unknown> | undefined, pipelines: PipelineDefinition[]): RuleContext {
  const modules = roles === undefined ? [] : [{ use: AUTHZ_ROLES, config: { roles, anonymous: [] } }]
  const project: LoadedProject = {
    input: { config: { modules, triggers: [], http: null }, modules: {}, pipelines },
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

function removeTranslation(collection: string, permission: string): PipelineDefinition {
  return {
    name: `delete${collection}Translation`,
    steps: [
      'authn.requireUser',
      `authz.require:${collection}.${permission}`,
      { atomic: [`content.removeTranslation:${collection}`] },
    ],
  }
}

const GATED = [
  removeTranslation('pages', 'delete'),
  {
    ...removeTranslation('news', 'delete'),
    steps: [
      'authn.requireUser',
      'authz.require:news.delete',
      { atomic: ['content.removeTranslation:news?expectedUpdatedAt=required'] },
    ],
  },
]

describe('preset/translation-delete-permission', () => {
  it("is part of the layer's rules", () => {
    expect(layerRules).toContain(translationDeletePermissionRule)
  })

  it('names a role that saves a collection without deleting it, once per role, with every such collection', async () => {
    const findings = await translationDeletePermissionRule.check(
      contextFor({ admin: ['*'], editor: ['pages.read', 'pages.write', 'pages.manage', 'news.write'] }, GATED),
    )
    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({
      id: 'preset/translation-delete-permission:editor',
      severity: 'warning',
      fix: { kind: 'none' },
      where: { module: AUTHZ_ROLES, file: FILE },
    })
    expect(findings[0]?.message).toContain('role "editor"')
    expect(findings[0]?.message).toContain('news, pages')
    expect(findings[0]?.suggestion).toContain('news.delete, pages.delete')
  })

  it('is silent for a role that also deletes, through the permission, a collection wildcard or the full wildcard', async () => {
    const roles = {
      admin: ['*'],
      editor: ['pages.*', 'news.write', 'news.delete'],
      reader: ['pages.read', 'news.read'],
    }
    expect(await translationDeletePermissionRule.check(contextFor(roles, GATED))).toEqual([])
  })

  it('is silent while the pipeline that removes a translation needs only write, and without the roles module', async () => {
    expect(
      await translationDeletePermissionRule.check(
        contextFor({ editor: ['pages.write'] }, [removeTranslation('pages', 'write')]),
      ),
    ).toEqual([])
    expect(await translationDeletePermissionRule.check(contextFor(undefined, GATED))).toEqual([])
  })

  it('finds the pipeline the preset composes for a translated collection', async () => {
    const preset = definePreset({
      modules: [
        { use: '@michaelthielemann/kestrel-authn-multi' },
        { use: AUTHZ_ROLES },
        { use: '@michaelthielemann/kestrel-content-default' },
        { use: '@michaelthielemann/kestrel-validate-jsonschema', config: { schemas: {} } },
        { use: '@michaelthielemann/kestrel-events-inmemory' },
        { use: '@michaelthielemann/kestrel-events-direct' },
        { use: '@michaelthielemann/kestrel-ratelimit-memory' },
      ],
      features: [],
      collections: { pages: { kind: 'multi', fields: { title: { type: 'string', localized: true } } } },
    })
    const findings = await translationDeletePermissionRule.check(
      contextFor({ editor: ['pages.read', 'pages.write', 'pages.manage'] }, preset.pipelines),
    )
    expect(findings.map((finding) => finding.id)).toEqual(['preset/translation-delete-permission:editor'])
  })
})
