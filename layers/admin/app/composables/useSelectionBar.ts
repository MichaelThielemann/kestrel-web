import { computed, type ComputedRef } from 'vue'
import type { AdminTransition } from '#kestrel-admin/types/kestrel'
import type { SelectionScope, TooMany } from '#kestrel-admin/composables/useSelectAll'
import type { Translate } from '../actions/types'
import type { BulkAction } from '../utils/bulk-actions'
import { formatCount } from '../utils/count-format'
import { countMessage } from '../utils/count-message'
import type { FailureParts } from '../utils/display-text'
import { seesServerDetail } from '../utils/reason-text'
import { useT } from '#kestrel-admin/composables/useT'

/** An action on what is chosen; `action` is the name `SelectionScope` knows it by. */
export interface ChosenAction extends BulkAction {
  action?: string | AdminTransition
}

export interface SelectionBarOptions {
  /** Whether the texts speak of entries or of files. */
  area: 'listSelection' | 'mediaSelection'
  /** How many entries or files are chosen, for the texts about a limit. */
  count: () => number
  scope: () => SelectionScope | undefined
  /** The button that chooses all `n`, and its form for a narrow bar, which the first one contains. */
  selectAll: (n: string) => { label: string; short: string }
  onSelectAll: () => void
}

/** How many are chosen and how many of them the page does not show. */
export function chosenText(t: Translate, lang: string, count: number, elsewhere: number): string {
  const chosen = countMessage(t, 'selection.count', count)
  if (elsewhere === 0) return chosen
  return elsewhere === count
    ? t('list.selectedAllElsewhere', { chosen })
    : t('list.selectedElsewhere', { chosen, n: formatCount(elsewhere, lang) })
}

/** Why all entries cannot be chosen, and what to do. */
export function tooManyHits(
  t: Translate,
  lang: string,
  area: SelectionBarOptions['area'],
  { hits, most, sifted }: TooMany,
): FailureParts {
  const numbers = { hits: formatCount(hits, lang), most: formatCount(most, lang) }
  const fix = seesServerDetail() ? 'adminFix' : 'fix'
  if (sifted === true && area === 'mediaSelection')
    return {
      message: t('reason.mediaSelection.too-many-sifted', numbers),
      fix: t(`reason.mediaSelection.too-many-sifted.${fix}`, numbers),
    }
  return { message: t(`reason.${area}.too-many-hits`, numbers), fix: t(`reason.${area}.too-many-hits.${fix}`, numbers) }
}

/** The part of a selection bar that goes beyond the page shown: the choice of all entries beside the count, and which actions take no selection of this size and why. */
export function useSelectionBar(opts: SelectionBarOptions): {
  reading: ComputedRef<boolean>
  selectAll: ComputedRef<BulkAction[]>
  limited: (actions: readonly ChosenAction[]) => BulkAction[]
  notesFor: (actions: readonly ChosenAction[]) => FailureParts[]
} {
  const { t, lang } = useT()
  const number = (n: number) => formatCount(n, lang.value)
  const tooLarge = (limit: SelectionScope['tooManyHere'], { action }: ChosenAction) =>
    action !== undefined && limit?.blocks(action) === true

  const selectAll = computed<BulkAction[]>(() => {
    const all = opts.scope()?.all
    if (all === undefined) return []
    const { label, short } = opts.selectAll(number(all.hits))
    return [
      {
        key: 'select-all',
        label,
        short: { label: short, name: label },
        icon: 'check',
        beside: true,
        ...(all.read === undefined
          ? {}
          : {
              loading: true,
              progress: t('list.selectAllProgress', { done: number(all.read), total: number(all.hits) }),
            }),
        run: opts.onSelectAll,
      },
    ]
  })

  function limited(actions: readonly ChosenAction[]): BulkAction[] {
    return actions.map(({ action, ...entry }) => ({
      ...entry,
      disabled:
        entry.disabled === true ||
        tooLarge(opts.scope()?.tooManyHere, { ...entry, action }) ||
        tooLarge(opts.scope()?.tooManyChosen, { ...entry, action }),
    }))
  }

  function notesFor(actions: readonly ChosenAction[]): FailureParts[] {
    const { area } = opts
    const { tooMany, tooManyChosen, tooManyHere } = opts.scope() ?? {}
    const blocked = actions
      .filter((entry) => tooLarge(tooManyHere, entry))
      .map((entry) => t('list.stateQuoted', { state: entry.label }))
    const fix = seesServerDetail() ? 'adminFix' : 'fix'
    const n = number(opts.count())
    return [
      ...(tooMany === undefined ? [] : [tooManyHits(t, lang.value, area, tooMany)]),
      ...(tooManyChosen === undefined || !actions.some((entry) => tooLarge(tooManyChosen, entry))
        ? []
        : [
            {
              message: t(`reason.${area}.too-many-chosen`, { most: number(tooManyChosen.most), n }),
              fix: t(`reason.${area}.too-many-chosen.fix`, { over: number(opts.count() - tooManyChosen.most) }),
            },
          ]),
      ...(tooManyHere === undefined || blocked.length === 0
        ? []
        : [
            {
              message: t(`reason.${area}.too-many-here`, {
                actions: blocked.join(', '),
                most: number(tooManyHere.most),
                n,
              }),
              fix: t(`reason.${area}.too-many-here.${fix}`),
            },
          ]),
    ]
  }

  return { reading: computed(() => opts.scope()?.all?.read !== undefined), selectAll, limited, notesFor }
}
