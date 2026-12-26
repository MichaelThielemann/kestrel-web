import { computed, reactive, ref, watch } from 'vue'
import { keptInputs } from '../utils/kept-inputs'
import type { ComputedRef, Ref } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { isFieldVisible, validateField } from '#kestrel-admin/utils/kestrel'
import { fieldShownAt, pointerOfSteps, type RowMemory } from '../utils/row-memory'
import type { Translate } from '../actions/types'
import { invalidJsonText, validationText } from '../utils/validation-text'
import { formGaps } from '#kestrel-core/app/utils/form-gaps'
import { withBlockMarks } from '../utils/form-marks'
import { gapMarks, nestedGaps } from '../utils/gap-marks'
import { inFormOrder, placeName, type GapSchema } from '../utils/gap-places'
import { asFieldDef, blocksOf, withPropDefaults } from '../utils/edit-form'
import { findInTree, type BlockRow } from '../utils/block-tree'
import { humanizeFieldName } from '../utils/humanize'
import { byField, documentReferences, referencePlace, type DocumentForm, type DocumentReference } from '../utils/document-references'
import { mediaTypeFieldText } from '../utils/media-type-text'
import { matchesMediaAccept } from '#kestrel-core/app/utils/media-accept'
import { resolveLocalized } from '../utils/localized'
import type { RowErrorMap } from '../utils/row-errors'
import { BLOCK_SCOPE_PREFIX, type BlockReveal } from '../utils/editor-form-context'
import { useBlocks } from '#kestrel-admin/composables/useBlocks'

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
  /** Whether a write that does not go live may leave the required field `name` empty; absent, every empty required field refuses the save. */
  mayBeEmpty?: (name: string) => boolean
  /** Whether the next save creates the entry, which needs every required field, also one its condition hides. */
  creates?: () => boolean
  /** Whether the next save makes the content live or leaves it live; absent, every save counts as live. */
  savesLive?: () => boolean
  /** The definitions the order of the places comes from; absent, they stand as their fields are declared. */
  placeSchema?: () => GapSchema
  /** The content type of each of the files, by id, that the library holds; the form checks stored files against the types their fields accept with it. */
  mediaTypes?: (ids: string[]) => Promise<Record<string, string>>
}

/** A place where stored content breaks the rules of its field. */
export interface LimitPlace {
  key: string
  /** The place in the words of the admin. */
  where: string
  /** What the field says about its rule. */
  message: string
  /** The field of the document a write carries the place with. */
  field: string
  /** The label of that field. */
  fieldLabel: string
  blockId?: string
  /** The JSON Pointer of the place itself. */
  place: string
  /** The JSON Pointer a link to the place leads to. */
  pointer: string
  /** The labels of the fields whose values hide the place; empty for a place on screen. */
  hiddenBy: readonly string[]
  /** What the place breaks: the maximum of its list, or the file types its field accepts. */
  kind: 'limit' | 'type'
  /** Whether the next write carries the place, which the server then refuses. */
  blocking: boolean
  /** The files at the place whose type its field does not accept. */
  references?: readonly DocumentReference[]
}

export function useEditFormValidation(opts: UseEditFormValidationOptions) {
  const { fields, values, blocksField, t, lang, written, placeSchema, mediaTypes } = opts
  const savesLive = opts.savesLive ?? (() => true)

  const errors = reactive<Record<string, string>>({})
  const errorReasons = reactive<Record<string, string>>({})
  const blockErrors = ref<BlockErrors>(new Map())
  const rowErrors = reactive<RowErrors>({})

  interface HeldInput { label?: string; message?: string; place?: string }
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
      for (const sub of Object.values(block.slots ?? {})) if (Array.isArray(sub)) pending.push(...boundaryCast<BlockRow[]>(sub, 'json'))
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

  const listedInputs = () => [...invalidInputs.values()].flatMap((tokens) => [...tokens.values()]).filter((held) => held.place !== undefined)

  function heldCause(id: string, field: string, path: readonly string[]): string | undefined {
    const scope = blockScopeKey(id)
    const props = findInTree(blocksOf(values, blocksField.value), id)?.block.props ?? {}
    const wanted = ['', field, ...path].join('/')
    return [...(invalidInputs.get(scope)?.values() ?? [])].find((held) => held.place !== undefined && pointerOfSteps(props, held.place.split('/').slice(1), scope, rowMemory) === wanted)?.message
  }

  function heldPlaces(): { pointer: string; cause: string }[] {
    return listedInputs().flatMap(({ place = '', message = '' }) => {
      if (place.startsWith(BLOCK_SCOPE_PREFIX)) return []
      const [at = '', ...steps] = place.split('/')
      const pointer = pointerOfSteps(values, steps, at, rowMemory)
      return pointer === null ? [] : [{ pointer, cause: message }]
    })
  }

  const OVER_LIMIT_KEYS: readonly string[] = ['validation.overItems', 'validation.overFiles', 'validation.overChoices']

  const EMPTY_KEYS: readonly string[] = ['validation.required', 'validation.selectAtLeastOne']

  const SERVER_BOUND_KEYS: readonly string[] = ['validation.addressTooLong', 'validation.maxLength', 'validation.max', 'validation.min']

  function problemText(field: SerializedField, value: unknown, carrier?: string): string {
    const problem = validateField(asFieldDef(field), value, { entryField: carrier === undefined || carrier !== blocksField.value })
    if (!problem || OVER_LIMIT_KEYS.includes(problem.key)) return ''
    if (carrier !== undefined && SERVER_BOUND_KEYS.includes(problem.key) && !written().includes(carrier)) return ''
    return validationText(t, lang?.(), problem)
  }

  function emptyFields(): string[] {
    return Object.entries(fields.value)
      .filter(([name, field]) => isFieldVisible(field, values) && EMPTY_KEYS.includes(validateField(asFieldDef(field), values[name])?.key ?? ''))
      .map(([name]) => name)
  }

  function openGaps(): string[] {
    return savesLive() ? [] : emptyFields().filter((name) => opts.mayBeEmpty?.(name) === true)
  }

  function gapForm() {
    const body: Record<string, SerializedField> = blocksField.value ? { [blocksField.value]: { type: 'blocks', required: false, unique: false } } : {}
    return { fields: { ...body, ...fields.value }, blocks: blocksField.value ? useBlocks().blocks.value : [], blocksField: blocksField.value || undefined }
  }

  const nested = () => nestedGaps(gapForm(), values, blocksField.value ? blocksOf(values, blocksField.value) : [], t, lang?.())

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
    const paths = savesLive() ? emptyPlaces() : [...emptyFields().filter((name) => !open.includes(name)).map((name) => `/${name}`), ...hiddenRefused()]
    const empty = new Set(paths.map((path) => path.split('/')[1]))
    const texts = [t('validation.required'), t('validation.dateRangeBothEnds')]
    const otherProblem = Object.entries(errors).some(([name, message]) => message && !empty.has(name))
      || [...blockErrors.value.values()].some((marks) => marks.some((mark) => !texts.includes(mark.message)))
    return otherProblem ? [] : paths
  }

  function refuseRows(): boolean {
    const found = Object.entries(nested().rows)
    for (const [name, rows] of found) rowErrors[name] = rows
    return found.length === 0
  }

  const gapsShown = ref(false)
  const gaps = computed<Record<string, string>>(() =>
    Object.fromEntries((gapsShown.value ? openGaps() : []).filter((name) => !errors[name]).map((name) => [name, t('validation.requiredLive')])))

  const quiet = computed(() => (gapsShown.value && !savesLive() ? nested() : { fields: [], rows: {}, blocks: new Map<string, BlockMarks>() }))

  function validateOne(name: string) {
    const field = fields.value[name]
    if (!field) return
    Reflect.deleteProperty(errorReasons, name)
    errors[name] = isFieldVisible(field, values) && !openGaps().includes(name) ? problemText(field, values[name]) : ''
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
      if (!isFieldVisible(field, values)) { errors[name] = ''; continue }
      const own = open.includes(name) ? '' : problemText(field, values[name], name)
      const held = holdsInvalidInput(name)
      const listed = field.type !== 'repeater' && listedInputs().some((input) => input.place === `/${name}`)
      errors[name] = listed ? heldMessage(name) : own || (held && field.type !== 'repeater' ? heldMessage(name) : '')
      if (own || held) ok = false
    }
    if (savesLive() && !refuseRows()) ok = false
    if (hiddenRefused().length) ok = false
    return ok
  }

  const pageGaps = () => [...new Set([...emptyFields(), ...gapMarks(emptyPlaces(), gapForm(), blocksField.value ? blocksOf(values, blocksField.value) : [], t, lang?.()).fields])]

  function refuseEmpty(): boolean {
    for (const name of pageGaps()) errors[name] = problemText(fields.value[name]!, values[name])
    refuseRows()
    blockErrors.value = nested().blocks
    return emptyPlaces().length === 0
  }

  function markGaps(everywhere: boolean): string[] {
    const empty = everywhere ? pageGaps() : emptyFields()
    const required = [t('validation.required'), t('validation.dateRangeBothEnds')]
    for (const [name, message] of Object.entries(errors)) if (required.includes(message) && !empty.includes(name)) errors[name] = ''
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

  function isGap(field: SerializedField, value: unknown): boolean {
    const key = validateField(asFieldDef(field), value)?.key ?? ''
    return EMPTY_KEYS.includes(key) || (field.required && key === 'validation.dateRangeBothEnds')
  }

  function validateBlocksClientSide(): boolean {
    if (!blocksField.value) return true
    const { blocks: defs } = useBlocks()
    const byName = Object.fromEntries(defs.value.map((d) => [d.name, d]))
    const map: BlockErrors = new Map()
    const unread = new Set(listedInputs().map((input) => input.place))
    function walk(arr: BlockRow[]) {
      for (const b of arr) {
        const def = byName[b.type]
        const list: { field?: string; message: string; path?: string[] }[] = []
        const props = b.props ?? {}
        const shown = withPropDefaults(props, def?.fields ?? {})
        const scope = blockScopeKey(b.id)
        for (const [name, field] of Object.entries(def?.fields ?? {})) {
          if (!isFieldVisible(field, shown) || isGap(field, props[name]) || unread.has(`${scope}/${name}`)) continue
          const msg = problemText(field, props[name], blocksField.value)
          if (msg) list.push({ field: name, message: msg })
        }
        for (const held of invalidInputs.get(scope)?.values() ?? []) {
          const text = held.message ?? invalidJsonText(t)
          const at = held.place === undefined ? null : pointerOfSteps(props, held.place.split('/').slice(1), scope, rowMemory)
          if (at === null) list.push({ message: held.label ? `${held.label}: ${text}` : text })
          else {
            const [, name = '', ...path] = at.split('/')
            list.push({ field: name, message: text, ...(path.length ? { path } : {}) })
          }
        }
        if (list.length) map.set(b.id, list)
        if (b.slots) for (const sub of Object.values(b.slots)) if (Array.isArray(sub)) walk(boundaryCast<BlockRow[]>(sub, 'json'))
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
    return map.size === 0
  }

  function stillEmpty(id: string, marks: BlockMarks): BlockMarks {
    const texts = [t('validation.required'), t('validation.dateRangeBothEnds')]
    const marked = new Set(marks.flatMap((mark) => (mark.field !== undefined && texts.includes(mark.message) ? [mark.field] : [])))
    if (!marked.size) return []
    return (nested().blocks.get(id) ?? []).filter((mark) => mark.field !== undefined && marked.has(mark.field))
  }

  const overLimit = (field: SerializedField, value: unknown): string | undefined => {
    const problem = validateField(asFieldDef(field), value)
    return problem !== null && OVER_LIMIT_KEYS.includes(problem.key) ? validationText(t, lang?.(), problem) : undefined
  }
  const fieldName = (name: string, field: SerializedField) => resolveLocalized(field.label, lang?.() ?? 'en') ?? humanizeFieldName(name)

  interface Spot { name: string, field: SerializedField, value: unknown, pointer: string, block?: BlockRow }

  function spots(): Spot[] {
    const found: Spot[] = []
    for (const [name, field] of Object.entries(fields.value)) {
      if (name !== blocksField.value && isFieldVisible(field, values)) found.push({ name, field, value: values[name], pointer: `/${name}` })
    }
    if (!blocksField.value) return found
    const byName = Object.fromEntries(useBlocks().blocks.value.map((d) => [d.name, d]))
    const walk = (list: BlockRow[], at: string) => {
      for (const [index, block] of list.entries()) {
        const here = `${at}/${index}`
        const def = byName[block.type]
        const props = block.props ?? {}
        const shown = withPropDefaults(props, def?.fields ?? {})
        for (const [name, field] of Object.entries(def?.fields ?? {})) {
          if (isFieldVisible(field, shown)) found.push({ name, field, value: props[name], block, pointer: `${here}/props/${name}` })
        }
        if (block.slots) for (const [slot, sub] of Object.entries(block.slots)) if (Array.isArray(sub)) walk(boundaryCast<BlockRow[]>(sub, 'json'), `${here}/slots/${slot}`)
      }
    }
    walk(blocksOf(values, blocksField.value), `/${blocksField.value}`)
    return found
  }

  const documentForm = (): DocumentForm => ({ fields: fields.value, values, blocksField: blocksField.value, blocks: blocksField.value ? useBlocks().blocks.value : [] })
  const references = computed(() => documentReferences(documentForm()))
  const contentTypes = reactive(new Map<string, string | null>())
  const asked = new Set<string>()
  const mediaIds = computed(() => [...new Set(references.value.flatMap(({ accept, id }) => (accept === null ? [] : [id])))])
  watch(mediaIds, (ids) => {
    const missing = ids.filter((id) => !asked.has(id))
    if (!missing.length || !mediaTypes) return
    for (const id of missing) asked.add(id)
    mediaTypes(missing).then((found) => {
      for (const id of missing) contentTypes.set(id, found[id] ?? null)
    }, () => {
      for (const id of missing) asked.delete(id)
    })
  }, { immediate: true })

  function typePlaces(): LimitPlace[] {
    const form = documentForm()
    const wrong = references.value.filter(({ accept, id }) => {
      const contentType = contentTypes.get(id)
      return accept !== null && !!contentType && !matchesMediaAccept(contentType, accept)
    })
    return byField(wrong).map(([reference, ...others]): LimitPlace => ({
      ...referencePlace(reference, form, lang?.() ?? 'en', t),
      ...carried(reference.carrier),
      ...(reference.blockId === undefined ? {} : { blockId: reference.blockId }),
      key: `${reference.pointer}/type`,
      place: reference.pointer,
      message: mediaTypeFieldText(t, reference.accept ?? [], contentTypes.get(reference.id) ?? ''),
      kind: 'type',
      references: [reference, ...others],
    }))
  }

  function carried(name: string): Pick<LimitPlace, 'field' | 'fieldLabel' | 'blocking'> {
    const field = fields.value[name]
    return { field: name, fieldLabel: name === blocksField.value || !field ? t('error.blocksField') : fieldName(name, field), blocking: written().includes(name) }
  }

  const limitPlaces = computed(() => {
    const form = documentForm()
    const schema = placeSchema?.() ?? { fields: form.fields, blocks: form.blocks }
    const found: LimitPlace[] = []
    for (const { block, name, field, value, pointer } of spots()) {
      const message = overLimit(field, value)
      const where = block ? placeName(pointer, values, schema, lang?.() ?? 'en', t) : fieldName(name, field)
      if (message !== undefined) found.push({ where, message, ...carried(block ? blocksField.value : name), ...(block ? { blockId: block.id } : {}), key: pointer, place: pointer, pointer, hiddenBy: [], kind: 'limit' })
    }
    return inFormOrder([...found, ...typePlaces()], ({ place }) => place, values, schema, lang?.() ?? 'en', t)
  })
  const blockReveal = ref<BlockReveal | null>(null)
  const reveal = (id: string, inStructure: boolean) => { blockReveal.value = { id, n: (blockReveal.value?.n ?? 0) + 1, inStructure } }
  const revealLimitBlock = (id: string) => reveal(id, false)
  const showBlock = (id: string) => reveal(id, true)
  const limitBlocked = computed(() => limitPlaces.value.some((place) => place.blocking))
  const limitBlocks = computed(() => {
    const byBlock = new Map<string, string[]>()
    for (const { blockId, message } of limitPlaces.value) if (blockId !== undefined) byBlock.set(blockId, [...new Set([...(byBlock.get(blockId) ?? []), message])])
    return byBlock
  })

  return { errors, errorReasons, gaps, quiet, openGaps, blockErrors, rowErrors, validateOne, validateAll, refuseEmpty, emptyPlaces, markGaps, refusedGaps, stillEmpty, validateBlocksClientSide, markInvalid, holdsInput, heldPlaces, heldCause, kept, rowMemory, limitPlaces, limitBlocked, limitBlocks, blockReveal, revealLimitBlock, showBlock }
}
