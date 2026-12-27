import { computed, onUnmounted, shallowRef, watch } from 'vue'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { formGaps } from '#kestrel-core/app/utils/form-gaps'
import { MEDIA_TARGET, withoutReferences } from '#kestrel-core/held-references'
import type { EditorFormContext } from '../utils/editor-form-context'
import { valuesEqual } from '../utils/edit-form'
import { listedOf, placeName } from '../utils/gap-places'
import { labelOf } from '../utils/hidden-place'
import { fixApart } from '../utils/media-type-text'
import { groupedProblems, type Part, type Problem } from '../utils/grouped-problems'
import { liesIn, namesRefusal } from '../utils/notice-place'
import { seesServerDetail } from '../utils/reason-text'
import { missingText } from '../utils/refusal-lines'
import { rowProblems } from '../utils/row-errors'
import { pluralRule } from '../utils/validation-text'
import type { LimitPlace } from './useLimitPlaces'
import type { MissingPlace } from './useMissingReferences'
import { useT } from '#kestrel-admin/composables/useT'

interface Removal {
  part: Part | 'whole'
  count: number
  before: unknown
  after: unknown
}
interface Taken extends Removal {
  problems: Problem[]
}

/** A thing the notice says of a field, with the field it leads to. */
export interface UnshownLine {
  key: string
  field: string
  text: string
}

/** The places that stop a save or those that do not, as many as the notice names, and a line for the rest. */
export interface UnshownGroup {
  key: string
  stops: boolean
  lead: string
  lines: UnshownLine[]
  more?: string
}

/** Something the notice offers to take out of a field, or the way back: of that field, or of all where it names none. */
export interface UnshownAction {
  key: string
  field?: string
  restores: boolean
  text: string
  run: () => void
}

/** Where the values, the errors and the places of the fields come from that the form does not show. */
export interface UnshownInput {
  names: () => readonly string[]
  places: () => readonly MissingPlace[]
  limits: () => readonly LimitPlace[]
}

const isEmpty = (value: unknown) =>
  value === null || value === undefined || value === '' || (Array.isArray(value) && value.length === 0)
const isSingle = (value: unknown) => typeof value !== 'object'

/**
 * What is wrong in the fields of `form` that it does not show, and what can be done about it here: a single value is
 * emptied, a list and rows lose only the files and entries that are wrong or missing. A field whose required value
 * would go with them is left alone, and so is what no part of it can be taken out for. What was taken out can be put
 * back until the form takes a new baseline. Of many places only the first are named, those that stop a save before the
 * others, with what can be done about them; the next follow as these are settled. Where the ways back do not fit
 * beside that, there is one for all of them.
 */
export function useUnshownFields(form: EditorFormContext, input: UnshownInput) {
  const { t, lang } = useT()
  const taken = shallowRef<ReadonlyMap<string, readonly Taken[]>>(new Map())
  onUnmounted(
    watch(
      () => form.baselineGeneration.value,
      () => {
        taken.value = new Map()
      },
    ),
  )

  const schemaOf = () => form.placeSchema?.() ?? { fields: form.fields.value, blocks: [] }
  const causeOf = (text: string) => fixApart(t, [{ cause: text }]).problems[0]?.cause ?? text

  function refusedIn(name: string, label: string, field: SerializedField | undefined): Problem[] {
    if (!namesRefusal(field)) return []
    const own = form.errors[name]
    const rows = rowProblems(`/${name}`, form.pageFieldsBindings?.value.rowErrors?.[name] ?? {})
    return [
      ...(own ? [{ pointer: `/${name}`, where: label, cause: causeOf(own), stops: true }] : []),
      ...rows.map(({ pointer, cause }) => ({
        pointer,
        where: placeName(pointer, form.values, schemaOf(), lang.value, t),
        cause: causeOf(cause),
        stops: true,
      })),
    ]
  }

  function problemsOf(name: string, label: string): Problem[] {
    const found: Problem[] = [
      ...input
        .places()
        .filter(({ key }) => liesIn(key, name))
        .map(({ key, where, hiddenBy, kind, blocking, references }) => ({
          pointer: key,
          where,
          hiddenBy,
          cause: missingText(t, kind === 'file' ? MEDIA_TARGET : ''),
          stops: blocking,
          part: kind,
          references,
        })),
      ...input
        .limits()
        .filter(({ field }) => field === name)
        .map(({ place, where, hiddenBy, message, blocking, kind, references = [] }) => ({
          pointer: place,
          where,
          hiddenBy,
          cause: causeOf(message),
          stops: blocking,
          ...(kind === 'type' ? { part: 'wrong' as const, references } : {}),
        })),
    ]
    if (found.length > 0) return found
    const refused = refusedIn(name, label, form.fields.value[name])
    return refused.length > 0
      ? refused
      : (taken.value.get(name)?.find(({ before }) => valuesEqual(before, form.values[name]))?.problems ?? [])
  }

  function opensGap(name: string, after: unknown): boolean {
    const field = form.fields.value[name]
    const gaps = (value: unknown) =>
      field ? formGaps({ fields: { [name]: field }, blocks: [] }, { [name]: value }).paths : []
    const before = gaps(form.values[name])
    return gaps(after).some((path) => !before.includes(path))
  }

  function removalsOf(name: string, problems: readonly Problem[]): { possible: Removal[]; required: Removal[] } {
    const before = form.values[name]
    if (isEmpty(before) || problems.length === 0) return { possible: [], required: [] }
    const whole: Removal = { part: 'whole', count: 1, before, after: null }
    const found = isSingle(before)
      ? [whole]
      : (['wrong', 'file', 'entry'] as const).flatMap((part): Removal[] => {
          const references = problems.flatMap((problem) => (problem.part === part ? (problem.references ?? []) : []))
          const after = references.length > 0 ? withoutReferences({ [name]: before }, references)?.[name] : undefined
          return after === undefined ? [] : [{ part, count: references.length, before, after }]
        })
    const required = found.filter(({ after }) => opensGap(name, after))
    return { possible: found.filter((removal) => !required.includes(removal)), required }
  }

  function takenFrom(name: string): readonly Taken[] {
    const steps = taken.value.get(name) ?? []
    return steps.slice(0, steps.findLastIndex(({ after }) => valuesEqual(after, form.values[name])) + 1)
  }

  const fields = computed(() =>
    input.names().flatMap((name) => {
      const label = labelOf(form.fields.value[name], name, lang.value)
      const gone = takenFrom(name)
      const problems = isEmpty(form.values[name]) && gone.length > 0 ? [] : problemsOf(name, label)
      if (problems.length === 0 && gone.length === 0) return []
      const { possible: removals, required } = removalsOf(name, problems)
      const isIn = (all: readonly Removal[], { part }: Problem) =>
        all.some((removal) => removal.part === 'whole' || removal.part === part)
      const isStuck = (problem: Problem) => !isIn(removals, problem)
      const stuck = (problem: Problem) =>
        t(isIn(required, problem) ? 'editor.unshown.stuckRequired' : 'editor.unshown.stuck')
      const lines = groupedProblems(problems, form.values, schemaOf(), lang.value, t).map((problem, at) => ({
        key: `${name}/${at}`,
        field: name,
        stops: problem.stops,
        part: problem.part,
        stuck: isStuck(problem),
        text: [`${problem.where}: ${problem.cause}`, ...(isStuck(problem) ? [stuck(problem)] : [])].join(' '),
      }))
      return [{ name, label, problems, gone, removals, lines, stuck: problems.some(isStuck) }]
    }),
  )

  const lines = computed(() => fields.value.flatMap((field) => field.lines))
  const named = computed(() => {
    const rank = ({ stops, stuck }: { stops: boolean; stuck: boolean }) => (stops ? 0 : 2) + (stuck ? 1 : 0)
    return new Set([...lines.value].sort((a, b) => rank(a) - rank(b)).slice(0, listedOf(lines.value.length)))
  })

  const groups = computed(() => {
    const groupOf = (stops: boolean): UnshownGroup[] => {
      const all = lines.value.filter((line) => line.stops === stops)
      const shown = all.filter((line) => named.value.has(line))
      const rest = all.length - shown.length
      if (all.length === 0) return []
      const kind = stops
        ? 'refused'
        : all.length === lines.value.length
          ? 'lead'
          : shown.length === 0
            ? 'restAlone'
            : 'rest'
      return [
        {
          key: String(stops),
          stops,
          lead: t(`editor.unshown.${kind}_${pluralRule(lang.value, all.length)}`, { count: all.length }),
          lines: shown,
          ...(rest > 0 && shown.length > 0 ? { more: t('gaps.rest', { n: rest }) } : {}),
        },
      ]
    }
    return [...groupOf(true), ...groupOf(false)]
  })

  function listed(
    names: readonly string[],
    all: (names: readonly string[]) => string = (each) => each.join(', '),
  ): string {
    const shown = names.slice(0, listedOf(names.length))
    return shown.length < names.length
      ? t('gaps.more', { places: shown.join(', '), n: names.length - shown.length })
      : all(names)
  }

  const pending = computed(() => {
    const steps = fields.value.flatMap(({ label, gone }) => gone.map(({ part, count }) => ({ label, part, count })))
    const emptied = steps.flatMap(({ label, part }) => (part === 'whole' ? [label] : []))
    const removed = steps.flatMap(({ label, part, count }) =>
      part === 'whole'
        ? []
        : [t(`editor.unshown.part.${part}_${pluralRule(lang.value, count)}`, { count, field: label })],
    )
    return [
      ...(emptied.length > 0 ? [t('editor.unshown.emptied', { fields: listed(emptied) })] : []),
      ...(removed.length > 0 ? [t('editor.unshown.removed', { parts: listed(removed) })] : []),
    ]
  })

  const open = computed(() =>
    fields.value.map(({ name, removals }) => {
      const here = lines.value.filter((line) => line.field === name && named.value.has(line))
      return {
        name,
        removals: removals.filter(({ part }) => here.some((line) => part === 'whole' || line.part === part)),
      }
    }),
  )

  const fix = computed(() => {
    const stuck = fields.value
      .filter((field) => field.stuck)
      .map(({ label }) => t('editor.limit.fieldName', { name: label }))
    const names = listed(stuck, (all) => new Intl.ListFormat(lang.value, { type: 'conjunction' }).format(all))
    const verbs = new Set(
      open.value.flatMap(({ removals }) =>
        removals.map(({ part }) => (part === 'whole' ? ('empty' as const) : ('remove' as const))),
      ),
    )
    const [verb] = verbs.size > 1 ? ['both' as const] : verbs
    const stopsUnnamed = lines.value.some((line) => line.stops && !named.value.has(line))
    const goal = stuck.length > 0 ? 'others.' : stopsUnnamed ? 'next.' : ''
    return [
      ...(stuck.length > 0
        ? [
            t(
              `editor.unshown.fix.${seesServerDetail() ? 'stuckAdmin' : 'stuck'}_${pluralRule(lang.value, stuck.length)}`,
              { fields: names },
            ),
          ]
        : []),
      ...(verb === undefined ? [] : [t(`editor.unshown.fix.${goal}${verb}`)]),
    ].join(' ')
  })

  function write(values: Record<string, unknown>) {
    const change = () => {
      for (const [name, value] of Object.entries(values)) form.setField(name, value)
    }
    if (form.ownStep) form.ownStep(change)
    else change()
  }

  function take(name: string, step: Taken, before: readonly Taken[]) {
    taken.value = new Map(taken.value).set(name, [...before, step])
    write({ [name]: step.after })
  }

  const actions = computed((): UnshownAction[] => {
    const ways = fields.value.flatMap(({ name, label, gone: [first] }) =>
      first === undefined ? [] : [{ name, label, before: first.before }],
    )
    const all = ways.length + open.value.reduce((sum, { removals }) => sum + removals.length, 0)
    const isEach = ways.length === 1 || all <= listedOf(all)
    return [
      ...fields.value.flatMap(({ name, label, problems, gone }): UnshownAction[] => [
        ...(open.value.find((field) => field.name === name)?.removals ?? []).map((removal) => ({
          key: `${name}/${removal.part}`,
          field: name,
          restores: false,
          text:
            removal.part === 'whole'
              ? t('editor.unshown.empty', { field: label })
              : t(`editor.unshown.remove.${removal.part}_${pluralRule(lang.value, removal.count)}`, {
                  count: removal.count,
                  field: label,
                }),
          run: () => take(name, { ...removal, problems }, gone),
        })),
        ...ways
          .filter((way) => isEach && way.name === name)
          .map(({ before }) => ({
            key: `${name}/restore`,
            field: name,
            restores: true,
            text: t('editor.unshown.restore', { field: label }),
            run: () => write({ [name]: before }),
          })),
      ]),
      ...(isEach
        ? []
        : [
            {
              key: 'restore',
              restores: true,
              text: t('editor.unshown.restoreAll'),
              run: () => write(Object.fromEntries(ways.map(({ name, before }) => [name, before]))),
            },
          ]),
    ]
  })

  return { groups, pending, fix, actions }
}
