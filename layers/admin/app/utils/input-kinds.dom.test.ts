import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { ChoiceFieldOptions, DatetimeFieldOptions } from '#kestrel-core/app/utils/field-factories'
import type { DateRangeFieldDefOptions, LinkType, SerializedField } from '#kestrel-core/app/types/kestrel'
import * as factories from '#kestrel-core/app/utils/field-factories'
import { serializeCollection } from '#kestrel-core/collections-ui/serialize'
import { ADMIN_FIELD_TYPES } from '#kestrel-core/field-type-names'
import { customFieldTypes } from '#kestrel-core/field-types'
import { extractBlockDef } from '#kestrel-core/modules/blocks/extract-block'
import { FORM_FILES } from '../../../../e2e/inputs/form-files.ts'
import {
  INPUT_FIELDS,
  TYPES_NO_SITE_DECLARES,
  type InputDeclaration,
  type InputFieldName,
  type InputPlace,
} from '../../../../e2e/inputs/kinds.ts'
import { inputsType, inputsUi } from '../../../../playground/shared/inputs'
import { contentTypes } from '../../../../playground/shared/model'
import { builtinFieldComponents } from './field-components/builtin'

const BLOCK = 'e2e/fixtures/layer/app/blocks/Inputs.vue'
const declared: Readonly<Record<string, InputDeclaration>> = INPUT_FIELDS

const isDeclaration = (value: unknown): value is { [factories.KESTREL_FIELD]: SerializedField } =>
  typeof value === 'object' && value !== null && factories.KESTREL_FIELD in value
const isFactory = (value: unknown): value is (options: object) => unknown => typeof value === 'function'
const isFields = (value: unknown): value is Record<string, SerializedField> =>
  typeof value === 'object' && value !== null

function declaredIn(place: InputPlace): Record<string, SerializedField> {
  if (place === 'collection')
    return serializeCollection(
      'inputs',
      inputsType,
      { ...contentTypes, inputs: inputsType },
      { inputs: inputsUi },
      {},
      customFieldTypes({ inputs: inputsType }, {}),
    ).fields
  const { fields } = extractBlockDef(readFileSync(join(process.cwd(), BLOCK), 'utf8'), 'Inputs.vue')
  if (place === 'block') return fields
  const rows = fields.rows?.options?.fields
  if (!isFields(rows)) throw new Error(`${BLOCK} has no rows with fields`)
  return rows
}

describe('the fields of the input tests', () => {
  it('hold every type a factory declares', () => {
    const made = Object.entries(factories).flatMap(([name, factory]) => {
      if (!/.Field$/.test(name) || !isFactory(factory)) return []
      const declaration = factory({ choices: [], collection: 'pages', fields: {} })
      return [isDeclaration(declaration) ? declaration[factories.KESTREL_FIELD].type : `${name} declares no field`]
    })
    expect(made.length).toBeGreaterThan(0)
    expect(made.filter((type) => !Object.values(declared).some((field) => field.type === type))).toEqual([])
  })

  it('hold every type the admin has a component for, and only those are left out that no website declares', () => {
    const known = [...new Set([...ADMIN_FIELD_TYPES, ...Object.keys(builtinFieldComponents)])]
    const probed = new Set(Object.values(declared).map((field) => field.type))
    expect(known.filter((type) => !probed.has(type)).sort()).toEqual(Object.keys(TYPES_NO_SITE_DECLARES).sort())
  })

  it('hold every value of the options that change how a field is entered', () => {
    const displays = { select: 'tone', buttons: 'toneButtons', checkboxes: 'tones' } satisfies Record<
      NonNullable<ChoiceFieldOptions['display']>,
      InputFieldName
    >
    const precisions = { datetime: 'moment', date: 'day' } satisfies Record<
      NonNullable<DatetimeFieldOptions['precision']>,
      InputFieldName
    >
    const modes = { datetime: 'period', date: 'days', time: 'hours' } satisfies Record<
      NonNullable<DateRangeFieldDefOptions['mode']>,
      InputFieldName
    >
    const links = { external: 'webLink', internal: 'pageLink', email: 'mail', tel: 'phone' } satisfies Record<
      LinkType,
      InputFieldName
    >
    for (const [display, name] of Object.entries(displays)) expect(declared[name]?.options?.display, name).toBe(display)
    for (const [precision, name] of Object.entries(precisions))
      expect(declared[name]?.options?.precision ?? 'datetime', name).toBe(precision)
    for (const [mode, name] of Object.entries(modes))
      expect(declared[name]?.options?.mode ?? 'datetime', name).toBe(mode)
    for (const [type, name] of Object.entries(links)) expect(declared[name]?.options?.types, name).toEqual([type])
  })

  it.each(['block', 'row', 'collection'] as const)('are all declared alike in the %s of the test site', (place) => {
    const fields = declaredIn(place)
    const expected = Object.entries(declared).filter(([, field]) => field.missingIn?.[place] === undefined)
    expect(Object.keys(fields).sort()).toEqual(expected.map(([name]) => name).sort())
    for (const [name, { type, options = {}, relation = {} }] of expected)
      expect({ name, options: {}, relation: {}, ...fields[name] }).toMatchObject({ name, type, options, relation })
  })
})

describe('the forms of the input tests', () => {
  const ADMIN_APP = 'layers/admin/app'
  const TEXT_CONTROL =
    /<(?:Kestrel)?(?:Ui)?(?:TextInput|Textarea|NumberInput|TimeInput|DatePicker|DateRangePicker|Combobox|Richtext|MediaToolField)\b|<(?:input|textarea)\b/g

  it('hold every text control of the admin outside its field components', () => {
    const files = readdirSync(join(process.cwd(), ADMIN_APP), { recursive: true, encoding: 'utf8' }).filter(
      (file) => file.endsWith('.vue') && !/^components\/(?:ui|field)\//.test(file),
    )
    expect(files.length).toBeGreaterThan(0)
    const controls = files.map(
      (file) =>
        [file, readFileSync(join(process.cwd(), ADMIN_APP, file), 'utf8').match(TEXT_CONTROL)?.length ?? 0] as const,
    )
    expect(Object.fromEntries(controls.filter(([, count]) => count > 0))).toEqual(
      Object.fromEntries(Object.entries(FORM_FILES).map(([file, own]) => [file, own.length])),
    )
  })
})
