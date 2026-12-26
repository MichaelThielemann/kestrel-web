import { computed, onUnmounted, shallowRef, watch } from 'vue'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { formGaps } from '#kestrel-core/app/utils/form-gaps'
import { MEDIA_TARGET, withoutReferences, type HeldReference } from '#kestrel-core/held-references'
import type { EditorFormContext } from '../utils/editor-form-context'
import { valuesEqual } from '../utils/edit-form'
import { placeName } from '../utils/gap-places'
import { labelOf } from '../utils/hidden-place'
import { fixApart } from '../utils/media-type-text'
import { liesIn, namesRefusal } from '../utils/notice-place'
import { seesServerDetail } from '../utils/reason-text'
import { missingText } from '../utils/refusal-lines'
import { rowProblems } from '../utils/row-errors'
import { pluralRule } from '../utils/validation-text'
import type { LimitPlace } from './useEditFormValidation'
import type { MissingPlace } from './useMissingReferences'
import { useT } from '#kestrel-admin/composables/useT'

type Part = 'wrong' | 'file' | 'entry'
interface Problem { where: string, cause: string, stops: boolean, part?: Part, references?: readonly HeldReference[] }
interface Removal { part: Part | 'whole', count: number, before: unknown, after: unknown }
interface Taken extends Removal { problems: Problem[] }

/** A thing the notice says of a field, with the field it leads to. */
export interface UnshownLine {
  key: string
  field: string
  text: string
}

/** Something the notice offers to take out of a field, or the way back. */
export interface UnshownAction {
  key: string
  field: string
  text: string
  run: () => void
}

/** Where the values, the errors and the places of the fields come from that the form does not show. */
export interface UnshownInput {
  names: () => readonly string[]
  places: () => readonly MissingPlace[]
  limits: () => readonly LimitPlace[]
}

const isEmpty = (value: unknown) => value === null || value === undefined || value === '' || (Array.isArray(value) && value.length === 0)
const isSingle = (value: unknown) => typeof value !== 'object'

/**
 * What is wrong in the fields of `form` that it does not show, and what can be done about it here: a single value is
 * emptied, a list and rows lose only the files and entries that are wrong or missing. A field whose required value
 * would go with them is left alone, and so is what no part of it can be taken out for. What was taken out can be put
 * back until the form takes a new baseline.
 */
export function useUnshownFields(form: EditorFormContext, input: UnshownInput) {
  const { t, lang } = useT()
  const taken = shallowRef<ReadonlyMap<string, readonly Taken[]>>(new Map())
  onUnmounted(watch(() => form.baselineGeneration.value, () => { taken.value = new Map() }))

  const causeOf = (text: string) => fixApart(t, [{ cause: text }]).problems[0]?.cause ?? text

  function refusedIn(name: string, label: string, field: SerializedField | undefined): Problem[] {
    if (!namesRefusal(field)) return []
    const own = form.errors[name]
    const rows = rowProblems(`/${name}`, form.pageFieldsBindings?.value.rowErrors?.[name] ?? {})
    const schema = form.placeSchema?.() ?? { fields: form.fields.value, blocks: [] }
    return [
      ...(own ? [{ where: label, cause: causeOf(own), stops: true }] : []),
      ...rows.map(({ pointer, cause }) => ({ where: placeName(pointer, form.values, schema, lang.value, t), cause: causeOf(cause), stops: true })),
    ]
  }

  function problemsOf(name: string, label: string): Problem[] {
    const found: Problem[] = [
      ...input.places().filter(({ key }) => liesIn(key, name)).map(({ where, kind, blocking, references }) => ({ where, cause: missingText(t, kind === 'file' ? MEDIA_TARGET : ''), stops: blocking, part: kind, references })),
      ...input.limits().filter(({ field }) => field === name).map(({ where, message, blocking, kind, references = [] }) => ({ where, cause: causeOf(message), stops: blocking, ...(kind === 'type' ? { part: 'wrong' as const, references } : {}) })),
    ]
    if (found.length > 0) return found
    const refused = refusedIn(name, label, form.fields.value[name])
    return refused.length > 0 ? refused : taken.value.get(name)?.find(({ before }) => valuesEqual(before, form.values[name]))?.problems ?? []
  }

  function opensGap(name: string, after: unknown): boolean {
    const field = form.fields.value[name]
    const gaps = (value: unknown) => (field ? formGaps({ fields: { [name]: field }, blocks: [] }, { [name]: value }).paths : [])
    const before = gaps(form.values[name])
    return gaps(after).some((path) => !before.includes(path))
  }

  function removalsOf(name: string, problems: readonly Problem[]): Removal[] {
    const before = form.values[name]
    if (isEmpty(before) || problems.length === 0) return []
    const whole: Removal = { part: 'whole', count: 1, before, after: null }
    const found = isSingle(before)
      ? [whole]
      : (['wrong', 'file', 'entry'] as const).flatMap((part): Removal[] => {
          const references = problems.flatMap((problem) => (problem.part === part ? problem.references ?? [] : []))
          const after = references.length > 0 ? withoutReferences({ [name]: before }, references)?.[name] : undefined
          return after === undefined ? [] : [{ part, count: references.length, before, after }]
        })
    return found.filter(({ after }) => !opensGap(name, after))
  }

  function takenFrom(name: string): readonly Taken[] {
    const steps = taken.value.get(name) ?? []
    return steps.slice(0, steps.findLastIndex(({ after }) => valuesEqual(after, form.values[name])) + 1)
  }

  const fields = computed(() => input.names().flatMap((name) => {
    const field = form.fields.value[name]
    const label = labelOf(field, name, lang.value)
    const gone = takenFrom(name)
    const problems = isEmpty(form.values[name]) && gone.length > 0 ? [] : problemsOf(name, label)
    if (problems.length === 0 && gone.length === 0) return []
    const removals = removalsOf(name, problems)
    const isStuck = ({ part }: Problem) => !removals.some((removal) => removal.part === 'whole' || removal.part === part)
    const stuck = t(field?.required === true && !isEmpty(form.values[name]) ? 'editor.unshown.stuckRequired' : 'editor.unshown.stuck')
    const lines = problems.map((problem, at) => ({ key: `${name}/${at}`, field: name, stops: problem.stops, text: [`${problem.where}: ${problem.cause}`, ...(isStuck(problem) ? [stuck] : [])].join(' ') }))
    return [{ name, label, problems, gone, removals, lines, stuck: problems.some(isStuck) }]
  }))

  const stopping = computed(() => fields.value.flatMap(({ lines }) => lines.filter(({ stops }) => stops)))
  const others = computed(() => fields.value.flatMap(({ lines }) => lines.filter(({ stops }) => !stops)))

  const groups = computed((): { key: string, stops: boolean, lead: string, lines: UnshownLine[] }[] => {
    const lead = (kind: 'refused' | 'lead' | 'rest', count: number) => t(`editor.unshown.${kind}_${pluralRule(lang.value, count)}`, { count })
    return [
      ...(stopping.value.length > 0 ? [{ key: 'refused', stops: true, lead: lead('refused', stopping.value.length), lines: stopping.value }] : []),
      ...(others.value.length > 0 ? [{ key: 'rest', stops: false, lead: lead(stopping.value.length > 0 ? 'rest' : 'lead', others.value.length), lines: others.value }] : []),
    ]
  })

  const pending = computed(() => {
    const steps = fields.value.flatMap(({ label, gone }) => gone.map(({ part, count }) => ({ label, part, count })))
    const emptied = steps.flatMap(({ label, part }) => (part === 'whole' ? [label] : []))
    const removed = steps.flatMap(({ label, part, count }) => (part === 'whole' ? [] : [t(`editor.unshown.part.${part}_${pluralRule(lang.value, count)}`, { count, field: label })]))
    return [
      ...(emptied.length > 0 ? [t('editor.unshown.emptied', { fields: emptied.join(', ') })] : []),
      ...(removed.length > 0 ? [t('editor.unshown.removed', { parts: removed.join(', ') })] : []),
    ]
  })

  const fix = computed(() => {
    const stuck = fields.value.filter((field) => field.stuck).map(({ label }) => t('editor.limit.fieldName', { name: label }))
    const names = new Intl.ListFormat(lang.value, { type: 'conjunction' }).format(stuck)
    return [
      ...(stuck.length > 0 ? [t(`editor.unshown.fix.${seesServerDetail() ? 'stuckAdmin' : 'stuck'}_${pluralRule(lang.value, stuck.length)}`, { fields: names })] : []),
      ...(fields.value.some(({ removals }) => removals.length > 0) ? [t(stuck.length > 0 ? 'editor.unshown.fix.others' : 'editor.unshown.fix')] : []),
    ].join(' ')
  })

  function write(name: string, value: unknown) {
    const change = () => form.setField(name, value)
    if (form.ownStep) form.ownStep(change)
    else change()
  }

  const actions = computed(() => fields.value.flatMap(({ name, label, problems, gone, removals }): UnshownAction[] => [
    ...removals.map((removal) => ({
      key: `${name}/${removal.part}`,
      field: name,
      text: removal.part === 'whole' ? t('editor.unshown.empty', { field: label }) : t(`editor.unshown.remove.${removal.part}_${pluralRule(lang.value, removal.count)}`, { count: removal.count, field: label }),
      run: () => {
        taken.value = new Map(taken.value).set(name, [...gone, { ...removal, problems }])
        write(name, removal.after)
      },
    })),
    ...(gone[0] === undefined ? [] : [{ key: `${name}/restore`, field: name, text: t('editor.unshown.restore', { field: label }), run: () => write(name, gone[0]?.before) }]),
  ]))

  return { groups, pending, fix, actions }
}
