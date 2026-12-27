import type { BatchDeleteReport } from '#kestrel-admin/utils/collection-ops'
import { askingAs } from '../utils/asking-as'
import { usePauseRetry } from './usePauseRetry'
import type { Capability } from '#kestrel-admin/types/kestrel'
import type { EditorExpose } from '#kestrel-admin/utils/editor-expose'
import type { DisplayText } from '#kestrel-admin/utils/display-text'
import { deleteRecord, deleteTranslation, previewDeleteRecord } from '#kestrel-admin/actions/editor'
import { isOnline } from '../utils/delivery-retry'
import { consentRefused } from '../utils/delete-consent'
import { copyProbe } from '../utils/copy-probe'
import { liveProbe } from '../utils/live-probe'
import type { SelectionFacts } from '../utils/selection-facts'
import { useSchema } from './useSchema'
import type { NavigatePort, WithDeps } from '#kestrel-admin/actions/types'
import { toastUnexpected } from '#kestrel-admin/actions/steps/notify'
import { runAction } from '#kestrel-core/app/utils/actions'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import type { DeleteConflict } from '#kestrel-admin/composables/useListDelete'
import { useConfirmQuestion } from '#kestrel-admin/composables/useConfirmQuestion'
import { confirmBeforeWrite } from './useUnsavedGuard'

export interface RecordDeleteInput {
  collection: string
  id: string
  listPath: () => string
  referrers: () => Capability | undefined
  referrersMany?: () => Capability | undefined
  editor: () => EditorExpose | null
  recordName: () => string
  locale: () => string
  primary: () => string
  others: () => readonly string[]
  navigate: NavigatePort
  bypassGuard: () => void
}

/** The state and the three actions of the delete dialog of one record: the preview, deleting the record, deleting one translation. */
export function useRecordDelete(input: RecordDeleteInput) {
  const deps = useActionDeps()
  const { schema } = useSchema()
  const ask = useConfirmQuestion()
  const deleting = ref(false)
  const deleteError = ref<DisplayText | null>(null)
  const deleteErrorTone = ref<'warning' | null>(null)
  const deleteConflicts = ref<DeleteConflict[]>([])
  const deleteSessionExpired = ref(false)
  const deleteOpen = ref(false)
  const deleteReport = ref<BatchDeleteReport | null>(null)
  const deleteChanged = shallowRef<DisplayText | null>(null)
  const deleteFacts = computed<SelectionFacts | null>(() => {
    const report = deleteReport.value
    return report === null
      ? null
      : { chosen: 1, elsewhere: 0, copies: report.copies, copiesUnknown: report.copiesUnknown, inTab: false }
  })
  const ops = {
    setBusy: (on: boolean) => {
      deleting.value = on
    },
    busy: () => deleting.value,
    setError: (message: DisplayText | null, tone?: 'warning') => {
      deleteError.value = message
      deleteErrorTone.value = message === null ? null : (tone ?? null)
    },
    setSessionExpired: (on: boolean) => {
      deleteSessionExpired.value = on
    },
  }

  const preview = (asking: WithDeps['deps']) =>
    runAction(previewDeleteRecord, {
      deps: asking,
      collection: input.collection,
      ids: [input.id],
      capability: input.referrers(),
      many: input.referrersMany?.(),
      translationLocale: input.others().length > 0 ? input.locale() : undefined,
      live: liveProbe(schema.value, input.collection),
      locales: schema.value?.locales.all,
      shown: input.locale(),
      shownState: () => input.editor()?.savedStatus || undefined,
      copies: copyProbe(schema.value, input.collection, () => input.editor()?.workingCopy.pending),
    })

  async function onDelete() {
    if (deleting.value) return
    deleteError.value = null
    deleteConflicts.value = []
    deleteChanged.value = null
    deleteSessionExpired.value = false
    deleting.value = true
    try {
      const r = await preview(deps)
      toastUnexpected(deps, r)
      deleteReport.value = r.ok ? (r.result ?? null) : null
      deleteOpen.value = true
    } finally {
      deleting.value = false
    }
  }

  async function recheckDelete(background?: boolean) {
    if (!deleteOpen.value || !deleteReport.value?.pause || deleting.value) return
    const r = await preview({ ...deps, api: askingAs(deps.api, background) })
    toastUnexpected(deps, r)
    if (r.ok && r.result && deleteOpen.value) deleteReport.value = r.result
  }

  usePauseRetry(() => (deleteOpen.value ? (deleteReport.value?.pause ?? null) : null), recheckDelete)

  async function confirmDelete() {
    const release = await confirmBeforeWrite(ask)
    if (!release) return
    deleteChanged.value = null
    const agreed = deleteReport.value?.consent?.get(input.id)
    let refused: DisplayText | null = null
    const r = await runAction(deleteRecord, {
      deps,
      collection: input.collection,
      ids: [input.id],
      confirmed: true,
      hasDelivery: input.editor()?.hasDelivery ?? false,
      online: input.editor()?.delivery?.some(isOnline) ?? false,
      names: () => input.recordName() || undefined,
      expectedUpdatedAt: input.editor()?.pageUpdatedAt,
      onStale: () => input.editor()?.checkFreshness(),
      consentOf: () => agreed,
      onReferenced: (conflictId, refs, details) => {
        refused = consentRefused(deps.t, deps.lang?.() ?? 'en', details, agreed)
        if (refused === null) deleteConflicts.value = [{ id: conflictId, refs }]
      },
      ops,
      navigate: input.navigate,
      bypassGuard: input.bypassGuard,
      to: input.listPath(),
    })
    release()
    toastUnexpected(deps, r)
    if (refused !== null) return checkAgain(refused)
    if (r.ok) deleteOpen.value = false
  }

  async function checkAgain(refused: DisplayText) {
    deleting.value = true
    try {
      const r = await preview(deps)
      toastUnexpected(deps, r)
      deleteReport.value = r.ok ? (r.result ?? null) : null
      ops.setError(null)
      deleteChanged.value = refused
    } finally {
      deleting.value = false
    }
  }

  async function confirmDeleteTranslation() {
    const others = input.others()
    const target = others.includes(input.primary()) ? input.primary() : others[0]
    if (!target) return
    const release = await confirmBeforeWrite(ask)
    if (!release) return
    const r = await runAction(deleteTranslation, {
      deps,
      collection: input.collection,
      id: input.id,
      locale: input.locale(),
      confirmed: true,
      ops,
      navigate: input.navigate,
      bypassGuard: input.bypassGuard,
      expectedUpdatedAt: input.editor()?.pageUpdatedAt,
      onStale: () => input.editor()?.checkFreshness(),
      to: `/admin/${input.collection}/${input.id}?locale=${target}`,
    })
    release()
    toastUnexpected(deps, r)
    if (r.ok) deleteOpen.value = false
  }

  return {
    deleting,
    deleteError,
    deleteErrorTone,
    deleteConflicts,
    deleteSessionExpired,
    deleteOpen,
    deleteReport,
    deleteChanged,
    deleteFacts,
    onDelete,
    recheckDelete,
    confirmDelete,
    confirmDeleteTranslation,
  }
}
