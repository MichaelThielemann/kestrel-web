import { toRaw, type Ref } from 'vue'
import type { DisplayText } from '../utils/display-text'
import type { GapGroup } from '../utils/gap-places'
import { incompleteNotice, type RefusedWrite } from '../utils/gap-notice'
import type { Translate } from '../actions/types'

export interface GapRefusalOptions {
  formError: Ref<DisplayText>
  t: Translate
  blocksField: () => string
  /** Marks the places that are empty now and returns their pointers; `everywhere` includes rows and blocks. */
  mark: (everywhere: boolean) => string[]
  named: (groups: GapGroup[]) => string
  links: (groups: GapGroup[]) => NonNullable<Parameters<typeof incompleteNotice>[3]>['links']
  /** The pointers of the required places that are empty now. */
  empty: () => string[]
  /** Whether the place has one value for all languages. */
  shared: (pointer: string) => boolean
  elsewhere: (groups: GapGroup[]) => NonNullable<Parameters<typeof incompleteNotice>[3]>['elsewhere']
}

interface Held { shown: DisplayText, write: RefusedWrite, everywhere: boolean, others: GapGroup[], here: boolean }

/** Keeps the notice of a write refused for empty required fields, and its marks, true to the values until the last place is filled. */
export function useGapRefusal(opts: GapRefusalOptions) {
  let held: Held | null = null

  function hold(write: RefusedWrite, everywhere: boolean, others: GapGroup[] = [], here = true): void {
    held = { shown: toRaw(opts.formError.value), write, everywhere, others, here }
  }

  function unfilled(groups: readonly GapGroup[]): GapGroup[] {
    const empty = new Set(opts.empty())
    return groups.flatMap((group) => {
      const paths = group.paths.filter((path) => !opts.shared(path) || empty.has(path))
      const total = group.total - (group.paths.length - paths.length)
      return total > 0 ? [{ ...group, paths, total }] : []
    })
  }

  function follow(): boolean {
    if (!held || toRaw(opts.formError.value) !== held.shown) {
      held = null
      return false
    }
    const paths = held.here ? opts.mark(held.everywhere) : []
    const groups: GapGroup[] = [...(paths.length ? [{ paths, total: paths.length }] : []), ...unfilled(held.others)]
    if (!groups.length) {
      opts.formError.value = ''
      held = null
      return true
    }
    const notice = incompleteNotice(opts.t, held.write, opts.named(groups), { paths: groups.flatMap((group) => group.paths), blocksField: opts.blocksField(), links: opts.links(groups), elsewhere: opts.elsewhere(groups) })
    opts.formError.value = notice
    held.shown = notice
    return true
  }

  return { hold, follow }
}
