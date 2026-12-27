import { computed, reactive, watch } from 'vue'
import type { Ref } from 'vue'
import type { ValidationProblem } from '#kestrel-admin/utils/kestrel/field-validate'
import { matchesMediaAccept } from '#kestrel-core/app/utils/media-accept'
import type { Translate } from '../actions/types'
import {
  byField,
  documentReferences,
  referencePlace,
  wayTo,
  type DocumentForm,
  type DocumentReference,
} from '../utils/document-references'
import { inFormOrder, markedPlaces, type GapSchema } from '../utils/gap-places'
import { labelOf } from '../utils/hidden-place'
import { mediaTypeFieldText } from '../utils/media-type-text'
import { isOverLimit, type BrokenSpot } from './useFieldBounds'

/** A place where a value breaks the rules of its field. */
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
  /** Whether that field is the one of the blocks. */
  inBlocks?: boolean
  blockId?: string
  /** The way to the place from the document or the block: a field, then the position of a row and a field of it, and so on. */
  way: readonly string[]
  /** The JSON Pointer of the place itself. */
  place: string
  /** The JSON Pointer a link to the place leads to. */
  pointer: string
  /** The labels of the fields whose values hide the place; empty for a place on screen. */
  hiddenBy: readonly string[]
  /** What the place breaks: the maximum of its list, the longest length of its text, another bound of its field, or the file types its field accepts. */
  kind: 'limit' | 'length' | 'bound' | 'type'
  /** Whether the next write carries the place, which the server then refuses. */
  blocking: boolean
  /** The files at the place whose type its field does not accept. */
  references?: readonly DocumentReference[]
}

export interface UseLimitPlacesOptions {
  form: () => DocumentForm
  /** The values out of bounds that are to be named. */
  broken: Readonly<Ref<readonly BrokenSpot[]>>
  wording: (spot: BrokenSpot) => string
  written: () => readonly string[]
  /** The definitions the order of the places comes from; absent, they stand as their fields are declared. */
  placeSchema?: () => GapSchema
  mediaTypes?: (ids: string[]) => Promise<Record<string, string>>
  t: Translate
  lang?: () => string
}

const kindOf = (problem: ValidationProblem): LimitPlace['kind'] =>
  problem.key === 'validation.overLength' ? 'length' : isOverLimit(problem) ? 'limit' : 'bound'

/** The places of a form that break the rules of their fields, in the order of the form, and the blocks that hold one. */
export function useLimitPlaces({
  form,
  broken,
  wording,
  written,
  placeSchema,
  mediaTypes,
  t,
  lang,
}: UseLimitPlacesOptions) {
  const language = () => lang?.() ?? 'en'

  const references = computed(() => documentReferences(form()))
  const contentTypes = reactive(new Map<string, string | null>())
  const asked = new Set<string>()
  const mediaIds = computed(() => [
    ...new Set(references.value.flatMap(({ accept, id }) => (accept === null ? [] : [id]))),
  ])
  watch(
    mediaIds,
    (ids) => {
      const missing = ids.filter((id) => !asked.has(id))
      if (!missing.length || !mediaTypes) return
      for (const id of missing) asked.add(id)
      mediaTypes(missing).then(
        (found) => {
          for (const id of missing) contentTypes.set(id, found[id] ?? null)
        },
        () => {
          for (const id of missing) asked.delete(id)
        },
      )
    },
    { immediate: true },
  )

  function carried(name: string): Pick<LimitPlace, 'field' | 'fieldLabel' | 'inBlocks' | 'blocking'> {
    const { fields, blocksField } = form()
    return {
      field: name,
      ...(name === blocksField ? { inBlocks: true } : {}),
      fieldLabel:
        name === blocksField || !fields[name] ? t('error.blocksField') : labelOf(fields[name], name, language()),
      blocking: written().includes(name),
    }
  }

  function typePlaces(): LimitPlace[] {
    const wrong = references.value.filter(({ accept, id }) => {
      const contentType = contentTypes.get(id)
      return accept !== null && !!contentType && !matchesMediaAccept(contentType, accept)
    })
    return byField(wrong).map(([reference, ...others]): LimitPlace => ({
      ...referencePlace(reference, form(), language(), t),
      ...carried(reference.carrier),
      ...(reference.blockId === undefined ? {} : { blockId: reference.blockId }),
      key: `${reference.pointer}/type`,
      way: wayTo(reference),
      place: reference.pointer,
      message: mediaTypeFieldText(t, reference.accept ?? [], contentTypes.get(reference.id) ?? ''),
      kind: 'type',
      references: [reference, ...others],
    }))
  }

  const schemaOf = (): GapSchema => placeSchema?.() ?? { fields: form().fields, blocks: form().blocks }

  function boundPlaces(spot: BrokenSpot): LimitPlace[] {
    const { blockId, carrier, pointer, problem, way } = spot
    return markedPlaces([{ pointer, cause: wording(spot) }], form().values, schemaOf(), language(), t).map(
      (marked) => ({
        where: marked.label,
        message: marked.cause ?? '',
        ...carried(carrier),
        ...(blockId === undefined ? {} : { blockId }),
        key: pointer,
        way,
        place: pointer,
        pointer: marked.pointer ?? pointer,
        hiddenBy: marked.hiddenBy ?? [],
        kind: kindOf(problem),
      }),
    )
  }

  const limitPlaces = computed(() =>
    inFormOrder(
      [...broken.value.flatMap(boundPlaces), ...typePlaces()],
      ({ place }) => place,
      form().values,
      schemaOf(),
      language(),
      t,
    ),
  )

  const limitBlocked = computed(() => limitPlaces.value.some((place) => place.blocking))
  const limitBlocks = computed(() => {
    const byBlock = new Map<string, string[]>()
    for (const { blockId, message } of limitPlaces.value)
      if (blockId !== undefined) byBlock.set(blockId, [...new Set([...(byBlock.get(blockId) ?? []), message])])
    return byBlock
  })

  return { limitPlaces, limitBlocked, limitBlocks }
}
