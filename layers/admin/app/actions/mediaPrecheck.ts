import type { DisplayText } from '../utils/display-text'
import type { DeleteRefusal, ListPage, MediaItem, ReferenceTo, ReferrersAnswer, ReferrersManyAnswer } from '#kestrel-admin/types/api'
import type { Capability } from '#kestrel-admin/types/kestrel'
import { defineAction } from '#kestrel-core/app/utils/actions'
import { apiErrorDisplay } from '../utils/api-failure'
import { routeFrom } from '../utils/capabilities'
import { inBlocks } from '../utils/in-blocks'
import { defineUiStep } from './define'
import type { ActionDeps, WithDeps } from './types'

const FOLDER_PAGE_SIZE = 100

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
  /** List the files below `folderPaths` even when nothing needs checking. */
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
  /** Every file was looked up. */
  checked: boolean
  /** The site tracks references; `false` means nothing needed checking. */
  tracked: boolean
  /** Why a lookup request failed, worded by `apiErrorDisplay`; null when none failed. */
  failure: DisplayText | null
}

async function filesBelow(deps: ActionDeps, path: string): Promise<MediaItem[]> {
  const out: MediaItem[] = []
  for (let offset = 0; ; offset += FOLDER_PAGE_SIZE) {
    const page = await deps.api<ListPage<MediaItem>>(deps.capabilities.route('listMedia'), {
      query: { folder: path, recursive: true, limit: FOLDER_PAGE_SIZE, offset },
    })
    out.push(...page.items)
    if (page.items.length < FOLDER_PAGE_SIZE || out.length >= page.total) return out
  }
}

async function lookup(input: PreviewMediaDeleteInput, ids: readonly string[], { references, refused, undecided }: DeletePrecheck): Promise<void> {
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
    }
    return
  }
  if (!one) throw new Error('no referrers route')
  for (const id of ids) {
    const answer = await deps.api<ReferrersAnswer>(routeFrom(one, { id }))
    keep(id, answer.referrers, answer.refusals)
  }
}

const precheck = defineUiStep<PreviewMediaDeleteInput, DeletePrecheck>('media.precheck', async (ctx) => {
  const { deps, tracked } = ctx.input
  const report: DeletePrecheck = { references: new Map(), refused: new Set(), undecided: new Set(), folderFiles: [], checked: false, tracked, failure: null }
  ctx.result = report
  if (!tracked && !ctx.input.listFolders) return
  try {
    for (const path of ctx.input.folderPaths ?? []) report.folderFiles.push(...await filesBelow(deps, path))
    if (!tracked || (!ctx.input.many && !ctx.input.one)) return
    await lookup(ctx.input, [...new Set([...ctx.input.fileIds, ...report.folderFiles.map((f) => f.id)])], report)
    report.checked = true
  } catch (e) {
    report.failure = apiErrorDisplay(deps.t, e, deps.t('media.remove.unverified'))
    report.references.clear()
    report.refused.clear()
    report.undecided.clear()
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
