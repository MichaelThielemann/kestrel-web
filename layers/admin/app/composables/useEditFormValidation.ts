import { computed, reactive, ref } from 'vue'
import { keptInputs } from '../utils/kept-inputs'
import type { ComputedRef, Ref } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { isFieldVisible, validateField } from '#kestrel-admin/utils/kestrel'
import { fieldProblems, type ValidationProblem } from '#kestrel-admin/utils/kestrel/field-validate'
import { fieldShownAt, pointerOfSteps, stepsOfWay, type RowMemory } from '../utils/row-memory'
import type { Translate } from '../actions/types'
import { invalidJsonText, validationParts, validationText } from '../utils/validation-text'
import { formGaps } from '#kestrel-core/app/utils/form-gaps'
import { withBlockMarks } from '../utils/form-marks'
import { gapMarks, nestedGaps } from '../utils/gap-marks'
import { asFieldDef, blocksOf, withPropDefaults } from '../utils/edit-form'
import { findInTree, type BlockRow } from '../utils/block-tree'
import type { DocumentForm } from '../utils/document-references'
import type { GapSchema } from '../utils/gap-places'
import { formSpots, type FormSpot } from '../utils/form-spots'
import { isBelow, isOutOfBounds, spotProblems, useFieldBounds, type BrokenSpot } from './useFieldBounds'
import { besides, insert, rowErrorAt, rowProblems, type RowErrorMap } from '../utils/row-errors'
import { BLOCK_SCOPE_PREFIX, type BlockReveal } from '../utils/editor-form-context'
import { useBlocks } from '#kestrel-admin/composables/useBlocks'
import { useLimitPlaces } from './useLimitPlaces'

/** The key under which the fields of one block report `markInvalid`; no field name starts with it. */
export const blockScopeKey = (blockId: string) => `${BLOCK_SCOPE_PREFIX}${blockId}`

/** `alias` marks the refusal of the block's alias, which belongs to the folded alias section and not to a field. */
export type BlockErrors = Map<string, { field?: string; message: string; path?: string[]; alias?: true }[]>
/** The marks of one block. */
export type BlockMarks = NonNullable<ReturnType<BlockErrors['get']>>
export type RowErrors = Record<string, RowErrorMap>

export interface UseEditFormValidationOptions {
  fields: Ref<Record<string, SerializedField>>
  values: Record<string, unknown>
  blocksField: ComputedRef<string>
  t: Translate
  lang?: () => string
  /** The keys of the fields the next write carries. */
  written: () => readonly string[]
  /** The held input of a listed field changed: a notice that names the marked places has to be built again. */
  heldChanged?: () => void
  /** The document as it is stored; absent, no value counts as stored. */
  saved?: () => Record<string, unknown>
  /** Whether a write that does not go live may leave the required field `name` empty; absent, every empty required field refuses the save. */
  mayBeEmpty?: (name: string) => boolean
  /** Whether the next save creates the entry, which needs every required field, also one its condition hides. */
  creates?: () => boolean
  /** Whether the next save makes the content live or leaves it live; absent, every save counts as live. */
  savesLive?: () => boolean
  /** Whether the reader may not change the values: what is wrong with one is then named without a way out. */
  readOnly?: () => boolean
  /** The definitions the order of the places comes from; absent, they stand as their fields are declared. */
  placeSchema?: () => GapSchema
  /** The content type of each of the files, by id, that the library holds; the form checks stored files against the types their fields accept with it. */
  mediaTypes?: (ids: string[]) => Promise<Record<string, string>>
}

export function useEditFormValidation(opts: UseEditFormValidationOptions) {
  const { fields, values, blocksField, t, lang, written, placeSchema, mediaTypes } = opts
  const savesLive = opts.savesLive ?? (() => true)

  const errors = reactive<Record<string, string>>({})
  const errorReasons = reactive<Record<string, string>>({})
  const blockErrors = ref<BlockErrors>(new Map())
  const rowErrors = reactive<RowErrors>({})

  interface HeldInput {
    label?: string
    message?: string
    place?: string
  }
  const invalidInputs = new Map<string, Map<symbol, HeldInput>>()
  const holdsInput = ref(false)

  const rowMemory = new Map<string, RowMemory>()

  function entryShows(key: string, path: string): boolean {
    const [at = '', ...steps] = path.split('/')
    if (!key.startsWith(BLOCK_SCOPE_PREFIX)) return fieldShownAt(fields.value, values, steps, at, rowMemory)
    const pending = blocksOf(values, blocksField.value).slice()
    for (let block = pending.pop(); block; block = pending.pop()) {
      if (blockScopeKey(block.id) === key) {
        const defs = useBlocks().blocks.value.find((def) => def.name === block.type)?.fields ?? {}
        return fieldShownAt(defs, withPropDefaults(block.props ?? {}, defs), steps, at, rowMemory)
      }
      for (const sub of Object.values(block.slots ?? {}))
        if (Array.isArray(sub)) pending.push(...boundaryCast<BlockRow[]>(sub, 'json'))
    }
    return false
  }

  function markInvalid(key: string, token: symbol, invalid: boolean, label?: string, message?: string, place?: string) {
    const tokens = invalidInputs.get(key) ?? new Map<symbol, HeldInput>()
    const before = tokens.get(token)
    if (invalid) tokens.set(token, { label, message, place })
    else tokens.delete(token)
    if (tokens.size > 0) invalidInputs.set(key, tokens)
    else invalidInputs.delete(key)
    holdsInput.value = invalidInputs.size > 0
    const listed = invalid ? place : before?.place
    const changed = invalid ? message !== before?.message : !listedInputs().some((input) => input.place === listed)
    if (listed !== undefined && changed) {
      restate(listed, before?.message, invalid ? message : undefined)
      opts.heldChanged?.()
    }
  }

  function restate(place: string, was: string | undefined, now: string | undefined): void {
    const [at = '', ...steps] = place.split('/')
    if (!at.startsWith(BLOCK_SCOPE_PREFIX)) {
      const [name = ''] = steps
      const field = fields.value[name]
      if (steps.length !== 1 || !field || !errors[name]) return
      if (now !== undefined) errors[name] = now
      else if (errors[name] === was) errors[name] = problemText(field, values[name], name)
      return
    }
    const id = at.slice(BLOCK_SCOPE_PREFIX.length)
    const block = findInTree(blocksOf(values, blocksField.value), id)?.block
    const list = blockErrors.value.get(id)
    const pointer = block && pointerOfSteps(block.props ?? {}, steps, at, rowMemory)
    if (!block || !list || !pointer) return
    const [, name = '', ...path] = pointer.split('/')
    const def = useBlocks().blocks.value.find((candidate) => candidate.name === block.type)?.fields[name]
    const cause = now ?? (def && !path.length ? problemText(def, (block.props ?? {})[name], blocksField.value) : '')
    const next = list.flatMap((mark) => {
      const atPlace = mark.field === name && (mark.path ?? []).join('/') === path.join('/')
      if (!atPlace || (now === undefined && mark.message !== was)) return [mark]
      return cause ? [{ ...mark, message: cause }] : []
    })
    blockErrors.value = withBlockMarks(blockErrors.value, id, next)
  }

  const kept = keptInputs({ markInvalid, shown: entryShows })

  const holdsInvalidInput = (key: string) => (invalidInputs.get(key)?.size ?? 0) > 0

  function heldMessage(key: string): string {
    return [...(invalidInputs.get(key)?.values() ?? [])].find((held) => held.message)?.message ?? invalidJsonText(t)
  }

  const listedInputs = () =>
    [...invalidInputs.values()].flatMap((tokens) => [...tokens.values()]).filter((held) => held.place !== undefined)

  function heldCause(id: string, field: string, path: readonly string[]): string | undefined {
    const scope = blockScopeKey(id)
    const props = findInTree(blocksOf(values, blocksField.value), id)?.block.props ?? {}
    const wanted = ['', field, ...path].join('/')
    return [...(invalidInputs.get(scope)?.values() ?? [])].find(
      (held) =>
        held.place !== undefined && pointerOfSteps(props, held.place.split('/').slice(1), scope, rowMemory) === wanted,
    )?.message
  }

  function heldPlaces(): { pointer: string; cause: string }[] {
    return listedInputs().flatMap(({ place = '', message = '' }) => {
      if (place.startsWith(BLOCK_SCOPE_PREFIX)) return []
      const [at = '', ...steps] = place.split('/')
      const pointer = pointerOfSteps(values, steps, at, rowMemory)
      return pointer === null ? [] : [{ pointer, cause: message }]
    })
  }

  const EMPTY_KEYS: readonly string[] = ['validation.required', 'validation.selectAtLeastOne']

  const documentForm = (): DocumentForm => ({
    fields: fields.value,
    values,
    blocksField: blocksField.value,
    blocks: blocksField.value ? useBlocks().blocks.value : [],
  })
  const bounds = useFieldBounds(documentForm, opts.saved ?? (() => ({})))

  const wording = (problems: readonly ValidationProblem[]) =>
    problems
      .map((problem) => validationText(t, lang?.(), problem))
      .reduce((said, text) => besides(said || undefined, text), '')
  const spotText = ({ problem }: BrokenSpot) =>
    opts.readOnly?.() ? validationParts(t, wording([problem])).cause : wording([problem])

  function refusedProblems(field: SerializedField, value: unknown, carrier?: string): ValidationProblem[] {
    return fieldProblems(asFieldDef(field), value, {
      entryField: carrier === undefined || carrier !== blocksField.value,
    }).filter((problem) => carrier === undefined || isGapProblem(field, problem) || written().includes(carrier))
  }

  const problemText = (field: SerializedField, value: unknown, carrier?: string): string =>
    wording(refusedProblems(field, value, carrier))

  function emptyFields(): string[] {
    return Object.entries(fields.value)
      .filter(
        ([name, field]) =>
          isFieldVisible(field, values) &&
          EMPTY_KEYS.includes(validateField(asFieldDef(field), values[name])?.key ?? ''),
      )
      .map(([name]) => name)
  }

  function openGaps(): string[] {
    return savesLive() ? [] : emptyFields().filter((name) => opts.mayBeEmpty?.(name) === true)
  }

  function gapForm() {
    const body: Record<string, SerializedField> = blocksField.value
      ? { [blocksField.value]: { type: 'blocks', required: false, unique: false } }
      : {}
    return {
      fields: { ...body, ...fields.value },
      blocks: blocksField.value ? useBlocks().blocks.value : [],
      blocksField: blocksField.value || undefined,
    }
  }

  const nested = () =>
    nestedGaps(gapForm(), values, blocksField.value ? blocksOf(values, blocksField.value) : [], t, lang?.())

  const emptyPlaces = () => formGaps(gapForm(), values).paths

  function hiddenRefused(): string[] {
    return emptyPlaces().filter((path) => {
      const name = path.split('/')[1] ?? ''
      return hiddenByCondition(name) && (savesLive() || opts.creates?.() === true)
    })
  }

  function refusedGaps(): string[] {
    if (listedInputs().length) return []
    const open = openGaps()
    const paths = savesLive()
      ? emptyPlaces()
      : [
          ...emptyFields()
            .filter((name) => !open.includes(name))
            .map((name) => `/${name}`),
          ...hiddenRefused(),
        ]
    const empty = new Set(paths.map((path) => path.split('/')[1]))
    const texts = [t('validation.required'), t('validation.dateRangeBothEnds')]
    const otherProblem =
      Object.entries(errors).some(([name, message]) => message && !empty.has(name)) ||
      Object.values(rowErrors).some((rows) => rowProblems('', rows).some(({ cause }) => !texts.includes(cause))) ||
      [...blockErrors.value.values()].some((marks) => marks.some((mark) => !texts.includes(mark.message)))
    return otherProblem ? [] : paths
  }

  function refuseRows(): boolean {
    const found = Object.entries(nested().rows)
    for (const [name, rows] of found) rowErrors[name] = rows
    return found.length === 0
  }

  const gapsShown = ref(false)
  const gaps = computed<Record<string, string>>(() => ({
    ...Object.fromEntries(
      shownBroken.value
        .filter(({ blockId, way }) => blockId === undefined && way.length === 1)
        .map((spot) => [spot.carrier, spotText(spot)]),
    ),
    ...Object.fromEntries(
      (gapsShown.value ? openGaps() : [])
        .filter((name) => !errors[name])
        .map((name) => [name, t('validation.requiredLive')]),
    ),
  }))

  const quiet = computed(() => {
    const marks =
      gapsShown.value && !savesLive() ? nested() : { fields: [], rows: {}, blocks: new Map<string, BlockMarks>() }
    for (const spot of shownBroken.value) {
      const {
        blockId,
        way: [name = '', ...rows],
      } = spot
      if (blockId !== undefined)
        marks.blocks.set(blockId, [
          ...(marks.blocks.get(blockId) ?? []),
          { field: name, message: spotText(spot), ...(rows.length ? { path: rows } : {}) },
        ])
      else if (rows.length) insert((marks.rows[name] ??= {}), rows, spotText(spot))
    }
    return marks
  })

  function validateOne(name: string) {
    const field = fields.value[name]
    if (!field) return
    Reflect.deleteProperty(errorReasons, name)
    const shown = isFieldVisible(field, values)
    const problems = openGaps().includes(name) ? [] : refusedProblems(field, values[name], name)
    errors[name] = wording(
      problems.filter((problem) =>
        errors[name] ? shown || !isGapProblem(field, problem) : shown && !isOutOfBounds(problem),
      ),
    )
  }

  type MarkedSpot = Pick<FormSpot, 'blockId' | 'way'>
  const spotKey = ({ blockId = '', way }: MarkedSpot) => [blockId, ...way].join('/')
  const blockMarkAt = ({ blockId = '', way: [name, ...rows] }: MarkedSpot) =>
    blockErrors.value
      .get(blockId)
      ?.filter((mark) => mark.field === name && (mark.path ?? []).join('/') === rows.join('/')) ?? []

  function isMarked(spot: MarkedSpot): boolean {
    const {
      blockId,
      way: [name = '', ...rows],
    } = spot
    if (blockId !== undefined) return blockMarkAt(spot).length > 0
    return rows.length ? rowErrorAt(rowErrors[name], rows) !== undefined : !!errors[name]
  }

  function markSpot(spot: MarkedSpot, message: string): void {
    const {
      blockId,
      way: [name = '', ...rows],
    } = spot
    if (blockId !== undefined) {
      if (blockMarkAt(spot).some((mark) => mark.message === message)) return
      blockErrors.value = withBlockMarks(blockErrors.value, blockId, [
        ...(blockErrors.value.get(blockId) ?? []),
        { field: name, message, ...(rows.length ? { path: rows } : {}) },
      ])
      return
    }
    if (!rows.length) {
      errors[name] = besides(errors[name] || undefined, message)
      return
    }
    const marked = rowErrors[name] ?? {}
    insert(marked, rows, message)
    rowErrors[name] = marked
  }

  const isHeld = ({ blockId, way: [name = '', ...path] }: FormSpot): boolean =>
    blockId === undefined
      ? heldPlaces().some(({ pointer }) => pointer === ['', name, ...path].join('/'))
      : heldCause(blockId, name, path) !== undefined

  const judged = reactive(new Set<string>())

  const holderOf = (blockId?: string): Record<string, unknown> =>
    blockId === undefined ? values : (findInTree(blocksOf(values, blocksField.value), blockId)?.block.props ?? {})
  function judgedKey({ blockId, way }: MarkedSpot): string {
    const at = blockId === undefined ? (way[0] ?? '') : blockScopeKey(blockId)
    return [at, ...stepsOfWay(holderOf(blockId), way, at, rowMemory)].join('/')
  }

  function leaveField(name: string, blockId?: string): void {
    for (const spot of bounds.broken.value)
      if (spot.blockId === blockId && spot.way[0] === name && !isHeld(spot)) judged.add(judgedKey(spot))
  }

  function rowCount({ blockId, way: [name = ''] }: MarkedSpot): number {
    const rows = holderOf(blockId)[name]
    return Array.isArray(rows) ? rows.length : 0
  }

  const marksAny = () =>
    blockErrors.value.size > 0 ||
    Object.values(errors).some(Boolean) ||
    Object.values(rowErrors).some((rows) => Object.keys(rows).length > 0)

  function wrongSpots(): (FormSpot & { message: string })[] {
    return [...formSpots(documentForm())].flatMap((spot) => {
      const problems = isHeld(spot) ? [] : spotProblems(spot).filter((problem) => !isGapProblem(spot.field, problem))
      return problems.length ? [{ ...spot, message: wording(problems) }] : []
    })
  }

  function holdRefused(): () => void {
    const refused = new Map(
      (marksAny() ? wrongSpots() : []).filter(isMarked).map((spot) => [spotKey(spot), rowCount(spot)]),
    )
    return () => {
      for (const spot of refused.size ? wrongSpots() : []) {
        const inPlace = spot.way.length === 1 || refused.get(spotKey(spot)) === rowCount(spot)
        if (refused.has(spotKey(spot)) && inPlace && !isMarked(spot)) markSpot(spot, spot.message)
      }
    }
  }

  function refuseValues(inBlocks: boolean): boolean {
    const values = wrongSpots().map(({ blockId, way, carrier, message }) => ({ blockId, way, field: carrier, message }))
    const refused = [...values, ...limitPlaces.value.filter(({ kind }) => kind === 'type')].filter(
      ({ blockId, field }) => (blockId !== undefined) === inBlocks && written().includes(field),
    )
    for (const spot of refused) {
      markSpot(spot, spot.message)
      judged.add(judgedKey(spot))
    }
    return refused.length === 0
  }

  function hiddenByCondition(name: string): boolean {
    const field = fields.value[name]
    return field !== undefined && !isFieldVisible(field, values)
  }

  function validateAll(): boolean {
    let ok = true
    const open = openGaps()
    gapsShown.value = true
    for (const [name, field] of Object.entries(fields.value)) {
      Reflect.deleteProperty(errorReasons, name)
      if (!isFieldVisible(field, values)) {
        errors[name] = ''
        continue
      }
      const own = isGap(field, values[name]) && !open.includes(name) ? problemText(field, values[name]) : ''
      const held = holdsInvalidInput(name)
      const listed = field.type !== 'repeater' && listedInputs().some((input) => input.place === `/${name}`)
      errors[name] = listed ? heldMessage(name) : own || (held && field.type !== 'repeater' ? heldMessage(name) : '')
      if (own || held) ok = false
    }
    if (savesLive() && !refuseRows()) ok = false
    if (!refuseValues(false)) ok = false
    if (hiddenRefused().length) ok = false
    return ok
  }

  const pageGaps = () => [
    ...new Set([
      ...emptyFields(),
      ...gapMarks(emptyPlaces(), gapForm(), blocksField.value ? blocksOf(values, blocksField.value) : [], t, lang?.())
        .fields,
    ]),
  ]

  function refuseEmpty(): boolean {
    for (const name of pageGaps()) errors[name] = problemText(fields.value[name]!, values[name])
    refuseRows()
    blockErrors.value = nested().blocks
    return emptyPlaces().length === 0
  }

  function markGaps(everywhere: boolean): string[] {
    const empty = everywhere ? pageGaps() : emptyFields()
    const required = [t('validation.required'), t('validation.dateRangeBothEnds')]
    for (const [name, message] of Object.entries(errors))
      if (required.includes(message) && !empty.includes(name)) errors[name] = ''
    for (const name of empty) errors[name] = problemText(fields.value[name]!, values[name])
    if (!everywhere) return [...empty.map((name) => `/${name}`), ...hiddenRefused()]
    const found = nested()
    for (const name of Object.keys(rowErrors)) if (!(name in found.rows)) Reflect.deleteProperty(rowErrors, name)
    for (const [name, rows] of Object.entries(found.rows)) {
      const marked = rowErrors[name]
      if (!marked) rowErrors[name] = rows
      else {
        for (const key of Object.keys(marked)) Reflect.deleteProperty(marked, key)
        Object.assign(marked, rows)
      }
    }
    blockErrors.value = found.blocks
    return emptyPlaces()
  }

  const isGapProblem = (field: SerializedField, { key }: ValidationProblem): boolean =>
    EMPTY_KEYS.includes(key) || (field.required && key === 'validation.dateRangeBothEnds')

  function isGap(field: SerializedField, value: unknown): boolean {
    const problem = validateField(asFieldDef(field), value)
    return problem !== null && isGapProblem(field, problem)
  }

  function validateBlocksClientSide(): boolean {
    if (!blocksField.value) return true
    const map: BlockErrors = new Map()
    const unread = new Set(listedInputs().map((input) => input.place))
    function walk(arr: BlockRow[]) {
      for (const b of arr) {
        const list: { field?: string; message: string; path?: string[] }[] = []
        const props = b.props ?? {}
        const scope = blockScopeKey(b.id)
        for (const held of invalidInputs.get(scope)?.values() ?? []) {
          const text = held.message ?? invalidJsonText(t)
          const at =
            held.place === undefined ? null : pointerOfSteps(props, held.place.split('/').slice(1), scope, rowMemory)
          if (at === null) list.push({ message: held.label ? `${held.label}: ${text}` : text })
          else {
            const [, name = '', ...path] = at.split('/')
            list.push({ field: name, message: text, ...(path.length ? { path } : {}) })
          }
        }
        if (list.length) map.set(b.id, list)
        if (b.slots)
          for (const sub of Object.values(b.slots)) if (Array.isArray(sub)) walk(boundaryCast<BlockRow[]>(sub, 'json'))
      }
    }
    walk(blocksOf(values, blocksField.value))
    if (savesLive()) {
      for (const [id, marks] of nested().blocks) {
        const others = marks.filter((mark) => !unread.has(`${blockScopeKey(id)}/${mark.field}`))
        if (others.length) map.set(id, [...(map.get(id) ?? []), ...others])
      }
    }
    blockErrors.value = map
    refuseValues(true)
    return blockErrors.value.size === 0
  }

  function stillEmpty(id: string, marks: BlockMarks): BlockMarks {
    const texts = [t('validation.required'), t('validation.dateRangeBothEnds')]
    const marked = new Set(
      marks.flatMap((mark) => (mark.field !== undefined && texts.includes(mark.message) ? [mark.field] : [])),
    )
    if (!marked.size) return []
    return (nested().blocks.get(id) ?? []).filter((mark) => mark.field !== undefined && marked.has(mark.field))
  }

  const shownBroken = computed(() =>
    bounds.broken.value.filter(
      (spot) => !isBelow(spot.problem) || bounds.isStored(spot) || judged.has(judgedKey(spot)),
    ),
  )

  const { limitPlaces, limitBlocked, limitBlocks } = useLimitPlaces({
    form: documentForm,
    broken: shownBroken,
    wording: spotText,
    written,
    placeSchema,
    mediaTypes,
    t,
    lang,
  })

  const blockReveal = ref<BlockReveal | null>(null)
  const reveal = (id: string, inStructure: boolean) => {
    blockReveal.value = { id, n: (blockReveal.value?.n ?? 0) + 1, inStructure }
  }
  const revealLimitBlock = (id: string) => reveal(id, false)
  const showBlock = (id: string) => reveal(id, true)
  return {
    errors,
    errorReasons,
    gaps,
    quiet,
    openGaps,
    blockErrors,
    rowErrors,
    validateOne,
    leaveField,
    holdRefused,
    validateAll,
    refuseEmpty,
    emptyPlaces,
    markGaps,
    refusedGaps,
    stillEmpty,
    validateBlocksClientSide,
    markInvalid,
    holdsInput,
    heldPlaces,
    heldCause,
    kept,
    rowMemory,
    limitPlaces,
    limitBlocked,
    limitBlocks,
    blockReveal,
    revealLimitBlock,
    showBlock,
  }
}
