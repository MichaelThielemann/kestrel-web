import { defineAction } from '#kestrel-core/app/utils/actions'
import { outcomeWords } from '../utils/api-failure'
import { stopsRun } from '../utils/bulk-result'
import { joinFolder } from '../utils/library'
import { opItemKey, type OpItem } from '../utils/ops'
import { apiEach } from './steps/api'
import { mediaFields } from './steps/corrected'
import { opsBusy } from './steps/notify'
import { reloadWhen } from './steps/route'
import type { BusyPort, EachReport, RefreshPort, WithDeps } from './types'

export interface MoveItemsInput extends WithDeps {
  items: readonly OpItem[]
  dest: string
  ops: BusyPort
  refresh: RefreshPort
}

const pathIn = (dest: string, path: string): string => joinFolder(dest, path.slice(path.lastIndexOf('/') + 1))

const canGo = (item: OpItem, dest: string): boolean =>
  item.type === 'file' ||
  (dest !== item.path && !dest.startsWith(`${item.path}/`) && pathIn(dest, item.path) !== item.path)

/**
 * Moves files and folders into `dest`, one request each, and reports them by their `opItemKey`. A refused one does not
 * hold up the rest; a failure that every request would meet, see `stopsRun`, ends the run and leaves the rest where it
 * is. A folder that lies in `dest` already, or would go into itself, is left out.
 */
export const moveItems = defineAction<MoveItemsInput, EachReport<unknown>>({
  name: 'moveItems',
  steps: [
    opsBusy<MoveItemsInput, EachReport<unknown>>(true),
    apiEach<MoveItemsInput, EachReport<unknown>>('media.each:move', {
      items: ({ input }) => input.items.filter((item) => canGo(item, input.dest)).map(opItemKey),
      call: ({ input }, key) => {
        const { capabilities } = input.deps
        const item = input.items.find((entry) => opItemKey(entry) === key)
        if (item === undefined) throw new Error(`moveItems: no item goes by ${key}`)
        return item.type === 'file'
          ? {
              route: capabilities.route('updateMedia', { id: item.id }),
              outcome: outcomeWords(input.deps.t, 'fileMove'),
              body: { folder: input.dest },
            }
          : {
              route: capabilities.route('renameMediaFolder', { path: item.path }),
              outcome: outcomeWords(input.deps.t, 'folderMove'),
              body: { path: pathIn(input.dest, item.path) },
            }
      },
      policy: 'continue',
      corrects: mediaFields,
      stops: stopsRun,
      onDone: (ctx, report) => {
        ctx.result = report
      },
    }),
  ],
  always: [
    reloadWhen<MoveItemsInput, EachReport<unknown>>(
      'data.reload:media',
      (ctx) => ctx.result?.results.some((item) => !stopsRun(item)) === true,
    ),
    opsBusy<MoveItemsInput, EachReport<unknown>>(false),
  ],
})
