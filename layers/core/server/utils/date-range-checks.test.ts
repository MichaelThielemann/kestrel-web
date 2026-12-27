import { describe, expect, it } from 'vitest'
import { presetSchemas } from '#kestrel/pipelines'
import { dateRangeSchemaFailure } from './date-range-checks'

const collections = {
  news: { kind: 'multi' as const, fields: { title: { type: 'text' }, hours: { type: 'dateRange' } } },
}
const served = { news: { fieldOverrides: { hours: { options: { mode: 'time' } } } } }
const validator = (schemas: Record<string, unknown>) => [
  { use: '@michaelthielemann/kestrel-validate-jsonschema', config: { schemas } },
]

describe('dateRangeSchemaFailure', () => {
  it('refuses the boot when the preset got no collection UI and the served one edits the range in mode time', () => {
    const message =
      dateRangeSchemaFailure(validator(presetSchemas({ features: [], collections })), () => collections, {}, served) ??
      ''
    expect(message).toContain('collections-ui (date-range-schema)')
    expect(message).toContain('  news.hours')
    expect(message).toContain('definePreset()')
  })

  it('passes when the preset got the served collection UI', () => {
    expect(
      dateRangeSchemaFailure(
        validator(presetSchemas({ features: [], collections, collectionsUi: served })),
        () => collections,
        {},
        served,
      ),
    ).toBeUndefined()
  })

  it('reads the content model only when the check holds a date range schema', () => {
    const unreadable = () => {
      throw new Error('the content model cannot be read')
    }
    expect(
      dateRangeSchemaFailure(validator({ 'pages.body': { type: 'array' } }), unreadable, {}, served),
    ).toBeUndefined()
  })

  it('passes a schema given as a file path and a project without the schema check', () => {
    expect(
      dateRangeSchemaFailure(validator({ 'news.hours': 'schemas/news.hours.json' }), () => collections, {}, served),
    ).toBeUndefined()
    expect(dateRangeSchemaFailure([], () => collections, {}, served)).toBeUndefined()
  })
})
