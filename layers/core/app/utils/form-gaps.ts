import { HIDDEN_BLOCK_KEY } from '@michaelthielemann/kestrel-contracts/helpers/blocks'
import { isFieldVisible } from '../../condition'
import { isEmptyValue } from '../../empty-value'
import { defaultFillsRequired } from '../../prop-default'
import type { SerializedBlock, SerializedField } from '../types/kestrel'

/** The definitions of a form: its fields, the blocks they may hold and the field that holds them. */
export interface FormDefinitions {
  fields: Record<string, SerializedField>
  blocks: readonly SerializedBlock[]
  blocksField?: string
}

/** The empty required places of a form: JSON Pointers to the first ones and how many there are in all. */
export interface FormGaps {
  paths: string[]
  total: number
}

type Holder = Record<string, unknown>

interface Walk {
  blocks: ReadonlyMap<string, SerializedBlock>
  found: string[]
}

const isRecord = (value: unknown): value is Holder =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isField = (value: unknown): value is SerializedField => isRecord(value) && typeof value.type === 'string'

const fieldsIn = (value: unknown): Record<string, SerializedField> =>
  isRecord(value)
    ? Object.fromEntries(Object.entries(value).flatMap(([name, field]) => (isField(field) ? [[name, field]] : [])))
    : {}

const pointer = (name: string) => `/${name.replaceAll('~', '~0').replaceAll('/', '~1')}`

const isEmptyMember = (holder: Holder, name: string) => !Object.hasOwn(holder, name) || isEmptyValue(holder[name])

function rowGaps(walk: Walk, rows: unknown, fields: Record<string, SerializedField>, base: string): void {
  if (!Array.isArray(rows)) return
  rows.forEach((row: unknown, index) => {
    if (isRecord(row)) memberGaps(walk, row, fields, `${base}/${index}`)
  })
}

function memberGaps(
  walk: Walk,
  holder: Holder,
  fields: Record<string, SerializedField>,
  base: string,
  defaults: Holder = {},
  blocksField?: string,
): void {
  const scope = { ...defaults, ...holder }
  for (const [name, field] of Object.entries(fields)) {
    const at = `${base}${pointer(name)}`
    const required = field.required && (base === '' || isFieldVisible(field, scope))
    if (isEmptyMember(holder, name)) {
      const filledByDefault =
        Object.hasOwn(defaults, name) && !Object.hasOwn(holder, name) && defaultFillsRequired(field)
      if (required && !filledByDefault) walk.found.push(at)
    } else if (field.type === 'blocks' || name === blocksField) {
      blockGaps(walk, holder[name], at)
    } else if (field.type === 'repeater') {
      rowGaps(walk, holder[name], fieldsIn(field.options?.fields), at)
    } else if (field.type === 'dateRange' && required) {
      const range = holder[name]
      if (isRecord(range))
        for (const end of ['from', 'to']) if (isEmptyMember(range, end)) walk.found.push(`${at}/${end}`)
    }
  }
}

function blockGaps(walk: Walk, list: unknown, base: string): void {
  if (!Array.isArray(list)) return
  list.forEach((node: unknown, index) => {
    if (!isRecord(node) || node[HIDDEN_BLOCK_KEY] === true) return
    const block = typeof node.type === 'string' ? walk.blocks.get(node.type) : undefined
    if (!block) return
    const at = `${base}/${index}`
    const defaults = Object.fromEntries(
      Object.entries(block.fields).flatMap(([name, field]) =>
        field.default === undefined ? [] : [[name, field.default]],
      ),
    )
    if (isRecord(node.props)) memberGaps(walk, node.props, block.fields, `${at}/props`, defaults)
    else if (
      Object.values(block.fields).some((field) => field.required && !field.condition && !defaultFillsRequired(field))
    )
      walk.found.push(`${at}/props`)
    const slots = isRecord(node.slots) ? node.slots : {}
    for (const slot of block.slots ?? []) blockGaps(walk, slots[slot], `${at}/slots${pointer(slot)}`)
  })
}

/**
 * The empty required places of the form as it stands, as JSON Pointers from the document down, judged as the server
 * judges live content: at every depth, without hidden blocks. In a block or row a field its condition hides is not
 * required; a field of the document itself stays required, because there the content model decides.
 */
export function formGaps(
  form: FormDefinitions,
  values: Record<string, unknown>,
  limit = Number.MAX_SAFE_INTEGER,
): FormGaps {
  const walk: Walk = { blocks: new Map(form.blocks.map((block) => [block.name, block])), found: [] }
  memberGaps(walk, values, form.fields, '', {}, form.blocksField)
  return { paths: walk.found.slice(0, limit), total: walk.found.length }
}
