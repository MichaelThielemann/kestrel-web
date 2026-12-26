import type { DisplayText } from '../utils/display-text'
import type { DeleteRefusal, MediaFolder, MediaItem, ReferenceTo, ReferrersAnswer, ReferrersManyAnswer } from '#kestrel-admin/types/api'
import type { Capability } from '#kestrel-admin/types/kestrel'
import { defineAction } from '#kestrel-core/app/utils/actions'
import { apiErrorDisplay, withOwnFix } from '../utils/api-failure'
import { toApiError } from '#kestrel-core/app/utils/api-error'
import { routeFrom } from '../utils/capabilities'
import { pauseOf, type ServerPause } from '../utils/server-pause'
import { countMessage } from '../utils/count-message'
import { inBlocks } from '../utils/in-blocks'
import { readPages } from '../utils/list-reader'
import { withFix } from '#kestrel-admin/utils/display-text'
import { defineUiStep } from './define'
import type { ActionDeps, WithDeps } from './types'

export interface PreviewMediaDeleteInput extends WithDeps {
  fileIds: readonly string[]
  /** Folders being removed; the files anywhere below them are checked too. */
  folderPaths?: readonly string[]
  /** `mediaReferrersMany`, asked in blocks of 200 ids. */
  many?: Capability
  /** `mediaReferrers`, asked once per id when `many` is missing. */
  one?: Capability
  /** Whether the site tracks references; without them there is nothing to check. */
  tracked: boolean
  /** List what is below `folderPaths`, files and folders, even when nothing needs checking. */
  listFolders?: boolean
}

export interface DeletePrecheck {
  /** Referrers per file id, only for ids that have at least one. */
  references: Map<string, ReferenceTo[]>
  /** The file ids the server says it would refuse to delete; an id its answer leaves open is not among them. */
  refused: Set<string>
  /** The file ids the answer does not say anything about: whether their delete is refused is open. */
  undecided: Set<string>
  /** The files below the folders being removed. */
  folderFiles: MediaItem[]
  /** The contents of the folders being removed were read to the end. */
  read: boolean
  /** The paths of all folders of the library, where `listFolders` asked for what is below the removed ones; null otherwise. */
  folders: string[] | null
  /** Every file was looked up. */
  checked: boolean
  /** How many files were not looked up because a request failed after others had answered; 0 where none or all of them were. */
  unchecked: number
  /** The site tracks references; `false` means nothing needed checking. */
  tracked: boolean
  /** Why a lookup request failed, worded by `apiErrorDisplay`; null when none failed. */
  failure: DisplayText | null
  /** The lookup met a server that is not ready to say; asking again later can tell. */
  pause: ServerPause | null
}

async function filesBelow(deps: ActionDeps, path: string): Promise<MediaItem[] | null> {
  const read = await readPages<MediaItem>(deps.api, {
    route: deps.capabilities.route('listMedia'), maxLimit: deps.capabilities.maxLimit('listMedia'), query: { folder: path, recursive: true },
  })
  return read === null || read.moved ? null : read.rows
}

async function lookup(input: PreviewMediaDeleteInput, ids: readonly string[], { references, refused, undecided }: DeletePrecheck, onChecked: (count: number) => void): Promise<void> {
  const keep = (id: string, refs: ReferenceTo[] | undefined, refusals: DeleteRefusal[] | undefined) => {
    if (refs?.length) references.set(id, refs)
    if (refusals === undefined) undecided.add(id)
    else if (refusals.length) refused.add(id)
  }
  const { deps, many, one } = input
  if (many) {
    for (const block of inBlocks(ids)) {
      const answer = await deps.api<ReferrersManyAnswer>(routeFrom(many), { query: { ids: block.join(',') } })
      for (const id of block) keep(id, answer.referrers[id], answer.refusals?.[id])
      onChecked(block.length)
    }
    return
  }
  if (!one) throw new Error('no referrers route')
  for (const id of ids) {
    const answer = await deps.api<ReferrersAnswer>(routeFrom(one, { id }))
    keep(id, answer.referrers, answer.refusals)
    onChecked(1)
  }
}

const precheck = defineUiStep<PreviewMediaDeleteInput, DeletePrecheck>('media.precheck', async (ctx) => {
  const { deps, tracked } = ctx.input
  const report: DeletePrecheck = { references: new Map(), refused: new Set(), undecided: new Set(), folderFiles: [], read: false, folders: null, checked: false, unchecked: 0, tracked, failure: null, pause: null }
  ctx.result = report
  if (!tracked && !ctx.input.listFolders) return
  const paths = ctx.input.folderPaths ?? []
  let ids: readonly string[] = []
  let answered = 0
  try {
    for (const path of paths) {
      const files = await filesBelow(deps, path)
      if (files === null) {
        report.folderFiles = []
        report.failure = withFix(countMessage(deps.t, 'media.remove.unread', paths.length), deps.t('list.deleteRefsUnverified.fix'))
        return
      }
      report.folderFiles.push(...files)
    }
    if (paths.length && ctx.input.listFolders) report.folders = (await deps.api<MediaFolder[]>(deps.capabilities.route('listMediaFolders'))).map(({ folder }) => folder)
    report.read = true
    if (!tracked || (!ctx.input.many && !ctx.input.one)) return
    ids = [...new Set([...ctx.input.fileIds, ...report.folderFiles.map((f) => f.id)])]
    await lookup(ctx.input, ids, report, (count) => { answered += count })
    report.checked = true
  } catch (e) {
    report.pause = pauseOf(toApiError(e))
    report.unchecked = answered === 0 ? 0 : ids.length - answered
    const failure = !report.read
      ? apiErrorDisplay(deps.t, e, countMessage(deps.t, 'media.remove.unread', paths.length))
      : apiErrorDisplay(deps.t, e, answered === 0 ? deps.t(paths.length || ids.length > 1 ? 'media.remove.unverifiedPlural' : 'media.remove.unverified') : countMessage(deps.t, 'media.remove.unverifiedCount', report.unchecked))
    report.failure = withOwnFix(failure, toApiError(e), deps.t('list.deleteRefsUnverified.fix'))
  }
})

/** Looks up which of the files, and of the files below the folders, pages still use. */
export const previewDeleteItems = defineAction<PreviewMediaDeleteInput, DeletePrecheck>({
  name: 'previewDeleteItems',
  steps: [precheck],
})

/** Whether a removal must stop at a dialog: something is in use, or the site tracks references and the lookup did not finish. */
export function needsWarning(report: DeletePrecheck): boolean {
  return report.tracked && (!report.checked || report.references.size > 0)
}
