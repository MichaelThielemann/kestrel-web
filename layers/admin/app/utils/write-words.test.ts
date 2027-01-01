import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const APP = fileURLToPath(new URL('..', import.meta.url))
const SHOWS = /(?<![\w.])(?<!function )(failureDisplay|failureText|failureParts|apiErrorDisplay|toastFailure)\(/g
const NAMES_THE_WRITE = /\boutcome\b|\boutcomeWords\(|\bsentAs\(|\bsave: |\bwrite: false\b/

const DEFINES = ['utils/api-failure.ts']

function sources(dir = ''): string[] {
  return readdirSync(APP + dir, { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}${entry.name}`
    if (entry.isDirectory()) return entry.name === '__fixtures__' ? [] : sources(`${path}/`)
    return /\.(ts|vue)$/.test(entry.name) && !/\.test\.ts$/.test(entry.name) && !DEFINES.includes(path) ? [path] : []
  })
}

function callAt(source: string, open: number): string {
  let depth = 0
  for (let at = open; at < source.length; at++) {
    if (source[at] === '(') depth++
    else if (source[at] === ')' && --depth === 0) return source.slice(open + 1, at)
  }
  return source.slice(open + 1)
}

function apiRequestHandlers(source: string): [number, number][] {
  return [...source.matchAll(/\bonError(?:: )?\(ctx, err\)(?: =>)? \{/g)].map((found) => {
    let depth = 0
    let at = found.index + found[0].length - 1
    for (; at < source.length; at++) {
      if (source[at] === '{') depth++
      else if (source[at] === '}' && --depth === 0) break
    }
    return [found.index, at]
  })
}

function unnamed(): string[] {
  return sources()
    .flatMap((file) => {
      const source = readFileSync(APP + file, 'utf8')
      const carried = apiRequestHandlers(source)
      return [...source.matchAll(SHOWS)].flatMap((found) => {
        if (carried.some(([from, to]) => found.index > from && found.index < to)) return []
        const call = callAt(source, found.index + found[0].length - 1)
        if (NAMES_THE_WRITE.test(call)) return []
        return [`${file}: ${/\bt\('([\w.-]+)'/.exec(call)?.[1] ?? call.replace(/\s+/g, ' ').trim().replace(/,$/, '')}`]
      })
    })
    .sort()
}

const READS_OR_CHANGES_NOTHING = [
  'components/BulkRestoreLeft.vue: trash.more.unread',
  'composables/useCollectionTrash.ts: trash.more.unread',
  "actions/mediaPrecheck.ts: deps.t, e, countMessage(deps.t, 'media.remove.unread', paths.length)",
  "actions/mediaPrecheck.ts: deps.t, e, answered === 0 ? deps.t(paths.length || ids.length > 1 ? 'media.remove.unverifiedPlural' : 'media.remove.unverified') : countMessage(deps.t, 'media.remove.unverifiedCount', report.unchecked)",
  'actions/mediaReplace.ts: mediaReplace.unchecked',
  'actions/revisions.ts: revisions.loadFailed',
  'components/AccountSessionsDialog.vue: account.sessions.loadFailed',
  'components/AdminSearch.vue: t, only.error, lead',
  "components/AdminSearch.vue: t, source.error, ''",
  'components/IdleSessionDialog.vue: t, failure.error, lead',
  'components/MediaUsageSection.vue: media.usage.failed',
  'components/MediaViewer.vue: media.metaLoadFailed',
  'components/SystemEvents.vue: events.dashLoadError',
  'components/SystemEventsInline.vue: events.dashLoadError',
  'components/SystemImages.vue: images.loadError',
  'components/SystemMigrations.vue: migrations.loadError',
  'components/SystemReferences.vue: references.links.loadError',
  'components/SystemReferences.vue: refs.loadError',
  'components/SystemReplication.vue: replication.loadError',
  'components/SystemReplication.vue: replication.pointsLoadError',
  'components/SystemUsers.vue: users.loadError',
  'components/SystemUsers.vue: users.secondFactorLoadFailed',
  'components/field/Media.vue: field.media.loadFailed',
  'components/field/Media.vue: field.media.lookupFailed',
  'components/field/Mounts.vue: field.mounts.loadFailed',
  'composables/useAuth.ts: t, lead, failure',
  'composables/useAutoRedirects.ts: redirects.auto.loadError',
  'composables/useBulkJobLink.ts: bulkJob.resultFailed',
  'composables/useBulkJobResult.ts: bulkJob.resultFailed',
  'composables/useBulkUndo.ts: bulkJob.startFailed',
  'composables/useCollectionTrash.ts: trash.loadError',
  'composables/useCollectionTrash.ts: trash.loadError',
  'composables/useEditForm.ts: editor.storedChangeFailed',
  'composables/useEditForm.ts: workingCopy.loadFailed',
  'composables/useEditFormDelivery.ts: editorStatus.delivery.unread.saved',
  'composables/useEditFormLocale.ts: editor.translationSourceFailed',
  'composables/useExportRefusals.ts: transfer.error.report',
  'composables/useInbox.ts: inbox.loadError',
  'composables/useInbox.ts: inbox.loadError',
  'composables/useInsights.ts: insights.load.loadError',
  'composables/useInsights.ts: insights.loadError',
  'composables/useInsights.ts: insights.statsLoadError',
  'composables/useListRows.ts: list.loadError',
  'composables/useListSearch.ts: list.searchPageOnly',
  'composables/useMediaFileLink.ts: media.fileLookupError',
  'composables/useMediaFramingSave.ts: mediaCrop.saveFailed',
  'composables/useMediaLibrary.ts: media.loadError',
  'composables/useMediaPick.ts: media.pick.checkFailed',
  'composables/useMediaTextSave.ts: media.loadError',
  'composables/useMediaTextSave.ts: media.metaSaveFailed',
  'composables/useMediaTrash.ts: media.trash.loadError',
  'composables/useMediaUsage.ts: media.usage.listFailed',
  'composables/usePageTree.ts: tree.loadError',
  'composables/useRecordOptions.ts: combobox.load_failed',
  'composables/useSchema.ts: bootFailure.schemaLoadError',
  'composables/useSelectAll.ts: t, jobRequestFailure(t, error, opts.unreadText(size.value)), error',
  'composables/useStaleStatus.ts: delivery.staleLoadError',
  'composables/useTransferExport.ts: transfer.error.describe',
  'composables/useTransferExport.ts: transfer.error.exportState',
  'composables/useTransferImport.ts: transfer.error.state',
  'composables/useUploadLimit.ts: media.limitLoadError',
  'composables/useWorkflowStatus.ts: workflow.statusFailed',
  'composables/useWorkingCopy.ts: workingCopy.discardFailed',
  'pages/admin/index.vue: dash.countError',
  'pages/admin/index.vue: dash.countError',
  'pages/admin/index.vue: dash.countError',
  'composables/useBrokenCount.ts: refs.loadError',
  'utils/login-errors.ts: login.busy',
  'utils/login-errors.ts: reauth.failed',
  "utils/delivery-lamp.ts: t, failure, ''",
]

const CARRIES_WORDS_OR_ANSWERED = [
  'actions/list.ts: deps, text, trace',
  "actions/media.ts: t, '', e",
  'actions/mediaReplace.ts: deps.t, reason, err',
  'actions/mediaReplace.ts: mediaReplace.busyFailed',
  'actions/mediaReplace.ts: mediaReplace.gone',
  'actions/steps/duplicate.ts: deps, lead, sent',
  'actions/steps/duplicate.ts: deps.t, lead, sent',
  'actions/steps/form.ts: t, detail, failure',
  'actions/steps/form.ts: t, detail, failure',
  'actions/steps/notify.ts: ctx.input.deps, text, picked, picked.note',
  'actions/steps/notify.ts: deps.t, message, trace',
  "actions/steps/notify.ts: t, answeredMessage(t, item, ''), item, { id: false }",
  'actions/steps/notify.ts: t, answeredMessage(t, last, led, names), last',
  'actions/steps/notify.ts: t, itemMessage(t, last, named, { collection: ctx.input.deps.collectionLabel }), last',
  'actions/steps/notify.ts: t, partial, item, { id: false }',
  'utils/transfer.ts: t, `${lead} ${said.message}`, toApiError(e), { idApart: true }',
]

describe('a failure shown for a write names what was written', () => {
  it('shows without words for the write only what reads', () => {
    expect(unnamed()).toEqual([...READS_OR_CHANGES_NOTHING, ...CARRIES_WORDS_OR_ANSWERED].sort())
  })
})
