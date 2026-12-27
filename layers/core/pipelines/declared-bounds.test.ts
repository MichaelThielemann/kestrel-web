import { effectiveModuleConfig } from '@michaelthielemann/kestrel'
import { pipelineSteps } from '@michaelthielemann/kestrel/definePipeline'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { silentLogger } from '@michaelthielemann/kestrel/logger'
import { createValidator } from '@michaelthielemann/kestrel-validate-jsonschema/impl'
import { describe, expect, it } from 'vitest'
import { contentModel, features } from '../../../playground/shared/model'
import fieldTypes from '../../../playground/shared/field-types'
import { presetModuleConfig, type PresetModuleConfigOptions } from './config'
import { definePreset } from './index'

const PASSWORD_HASH =
  'scrypt$522f4ac87bfe4bcd100ba47a7d2aaec2$dbfc3f2d6cc38a76b21973d7c6f6d310a09506581c665f1f6601fd8fb3fa9bc3959689aea3e389f4d53eb8c7e70791ad4065e308763dd44609904134f0f5ee98'
const code = { storage: 'text' as const, schema: { type: 'string' } }
const cell = { type: 'code' }
const bounded = { fieldOverrides: { cell: { type: 'text', options: { maxLength: 3 } } } }
const label = { singular: 'N', plural: 'N' }

const places: [place: string, collection: string, pipeline: string][] = [
  ['a translated field', 'notes', 'updateNotes'],
  ['a single collection', 'imprint', 'setImprint'],
  ['the settings', 'settings', 'setSettings'],
]

describe('the bounds of a field of a declared type shown as a text', () => {
  const types = boundaryCast<PresetModuleConfigOptions['model']['types']>(
    {
      ...contentModel.types,
      notes: { kind: 'multi', fields: { cell: { type: 'code', localized: true } } },
      imprint: { kind: 'single', fields: { cell } },
      settings: { ...contentModel.types.settings, fields: { ...contentModel.types.settings.fields, cell } },
    },
    'host',
  )
  const collectionsUi = {
    notes: { label, ...bounded },
    imprint: { label, ...bounded },
    settings: { label, ...bounded },
  }
  const options: PresetModuleConfigOptions = {
    dataDir: '/srv/kestrel/data',
    blobstore: { use: '@michaelthielemann/kestrel-blobstore-filesystem', config: { root: '/srv/kestrel/data/blobs' } },
    model: { ...contentModel, types },
    features,
    fieldTypes: { ...fieldTypes, code },
    collectionsUi,
    replication: { siteId: 'x' },
    roles: { roles: { admin: ['*'] }, anonymous: [] },
    bootstrap: { username: 'admin', passwordHash: PASSWORD_HASH },
  }

  it.each(places)('are checked where %s is written', async (_place, collection, pipeline) => {
    const modules = presetModuleConfig(options)
    const preset = definePreset({
      modules,
      features,
      collections: types,
      collectionsUi,
      fieldTypes: options.fieldTypes,
    })
    const steps = pipelineSteps(preset.pipelines.find((entry) => entry.name === pipeline)?.steps ?? [])
    expect(steps.map((step) => step.split('?')[0])).toContain(`validate.check:${collection}.cell`)
    const entry = modules.find((module) => module.use.endsWith('validate-jsonschema'))
    const { schemas } = boundaryCast<{ schemas: Record<string, Record<string, unknown>> }>(
      entry === undefined ? {} : effectiveModuleConfig(entry),
      'host',
    )
    const validator = await createValidator(
      { schemas: { [`${collection}.cell`]: schemas[`${collection}.cell`] ?? {} }, maxDepth: 32, maxNodes: 20_000 },
      process.cwd(),
      silentLogger,
    )
    expect(validator.check(`${collection}.cell`, 'abc').ok).toBe(true)
    expect(validator.check(`${collection}.cell`, 'abcd').ok).toBe(false)
    validator.close()
  })
})
