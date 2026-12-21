<script setup lang="ts">
import { humanizeFieldName } from '../../../utils/humanize'
import { resolveLocalized } from '#kestrel-admin/utils/localized'
import { findCollection } from '#kestrel-admin/utils/collections'
import { localePath } from '#kestrel-admin/utils/kestrel'
import type { EditorExpose } from '#kestrel-admin/utils/editor-expose'
import type { BatchDeleteReport } from '#kestrel-admin/utils/collection-ops'
import type { DeleteConflict } from '../../../composables/useListBatchActions'
import { deleteRecord, deleteTranslation, discardRecord, leaveEditor, previewDeleteRecord } from '#kestrel-admin/actions/editor'
import type { NavigatePort } from '#kestrel-admin/actions/types'
import { toastUnexpected } from '#kestrel-admin/actions/steps/notify'
import { boundaryCast } from '#kestrel/cast'
import { confirmDiscard, useUnsavedGuard } from '#kestrel-admin/composables/useUnsavedGuard'
import { runAction } from '#kestrel-core/app/utils/actions'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { useDuplicateRecord } from '#kestrel-admin/composables/useDuplicateRecord'
import { usePresence } from '#kestrel-admin/composables/usePresence'
import { useIsPhone } from '#kestrel-admin/composables/useIsPhone'
import { useRestoreBaseline } from '#kestrel-admin/composables/useRestoreBaseline'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useAdminTitle } from '#kestrel-admin/composables/useAdminTitle'
import { useT } from '#kestrel-admin/composables/useT'
import { useWorkflowControls } from '#kestrel-admin/composables/useWorkflowControls'
import type { DisplayText } from '#kestrel-admin/utils/display-text'

definePageMeta({ layout: 'admin', middleware: 'admin-auth', flush: true, foldRail: true, key: (route) => route.fullPath })

function firstParam(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '')
}

const route = useRoute()
const router = useRouter()
const collection = firstParam(route.params.collection)
const id = firstParam(route.params.id)

const localeParam = computed(() => (typeof route.query.locale === 'string' ? route.query.locale.trim() || undefined : undefined))

const listPath = computed(() => `/admin/${collection}${localeParam.value ? `?locale=${localeParam.value}` : ''}`)

const { t, lang } = useT()
const deps = useActionDeps()
const capabilities = deps.capabilities

const navigate: NavigatePort = async (d) => (d.kind === 'path' ? navigateTo(d.to) : router.replace({ query: d.query }))

const { locales: contentLocales, primary: primaryLocale, prefixPrimary } = useContentLocales()
const { schema } = useSchema()
const def = computed(() => findCollection(schema.value, collection) ?? null)
const missing = ref(false)
const unknownCollection = computed(() => schema.value !== null && def.value === null)
const hasCapability = computed(() => capabilities.hasVerb(collection, id === 'new' ? 'create' : 'readAny'))
const workflow = computed(() => def.value?.workflow)
const singular = computed(() => resolveLocalized(def.value?.label?.singular, lang.value) ?? humanizeFieldName(collection))
const plural = computed(() => resolveLocalized(def.value?.label?.plural, lang.value) ?? humanizeFieldName(collection))

const newTitle = computed(() => resolveLocalized(def.value?.label?.new, lang.value) ?? t('editor.newRecord', { collection: singular.value }))

const EDITOR_FORM_ID = 'record-editor'
const editorRef = ref<EditorExpose | null>(null)
const saving = computed(() => editorRef.value?.saving ?? false)
const canSave = computed(() => editorRef.value?.canSave ?? false)

const recordName = computed(() => editorRef.value?.recordTitle?.trim() || editorRef.value?.primaryTitle?.trim() || '')
const hasRecordTitle = computed(() => id !== 'new' && recordName.value !== '')
const loading = computed(() => editorRef.value === null)
const heading = computed(() => (id === 'new' ? newTitle.value : hasRecordTitle.value ? recordName.value : t('common.untitled')))

useAdminTitle(() => (unknownCollection.value || missing.value ? plural.value : loading.value && id !== 'new' ? singular.value : heading.value))

const translationNote = computed(() =>
  editorRef.value?.missingTranslation && editorRef.value.primaryTitle
    ? t('editor.translationOf', { title: editorRef.value.primaryTitle, loc: (editorRef.value.primaryLocale || '').toUpperCase() })
    : '',
)

const published = computed(() => workflow.value !== undefined && editorRef.value?.savedStatus === workflow.value.live)
const canPublish = computed(() => workflow.value !== undefined && id !== 'new' && (editorRef.value?.canWrite ?? false))

const publishBlocked = computed(() => editorRef.value?.missingTranslation === true)

const steps = useWorkflowControls({
  collection: def,
  id,
  locale: () => editorRef.value?.locale ?? localeParam.value ?? primaryLocale.value,
  editor: () => editorRef.value,
})
watch(() => [editorRef.value?.locale, def.value?.name] as const, () => { void steps.reload() }, { immediate: true })

const skipGuard = ref(false)
const bypassGuard = () => { skipGuard.value = true }

const deleting = ref(false)
const deleteError = ref<DisplayText | null>(null)
const deleteErrorTone = ref<'warning' | null>(null)
const deleteConflicts = ref<DeleteConflict[]>([])
const deleteSessionExpired = ref(false)
const deleteOpen = ref(false)
const deleteReport = ref<BatchDeleteReport | null>(null)
const deleteOps = {
  setBusy: (on: boolean) => { deleting.value = on },
  busy: () => deleting.value,
  setError: (message: DisplayText | null, tone?: 'warning') => { deleteError.value = message; deleteErrorTone.value = message === null ? null : (tone ?? null) },
  setSessionExpired: (on: boolean) => { deleteSessionExpired.value = on },
}

const canDeleteWhole = computed(() => id !== 'new' && capabilities.hasVerb(collection, 'delete'))
const canDeleteTranslation = computed(() =>
  def.value?.translatable === true && def.value?.mode === 'multi' && id !== 'new' && capabilities.hasVerb(collection, 'deleteTranslation'),
)
const canDelete = computed(() => canDeleteWhole.value || canDeleteTranslation.value)
const currentLocale = computed(() => editorRef.value?.locale ?? localeParam.value ?? primaryLocale.value)

const historyOpen = ref(false)
const showHistory = computed(() => id !== 'new' && capabilities.hasVerb(collection, 'revisions'))
const canLabel = computed(() => capabilities.hasVerb(collection, 'labelRevision'))
const canRestore = computed(() => capabilities.hasVerb(collection, 'restoreRevision'))

const { duplicating, canDuplicate: canDuplicateRecord, duplicate } = useDuplicateRecord(() => collection, {
  locale: () => currentLocale.value,
  dirty: () => editorRef.value?.dirty ?? false,
  bypassGuard,
})
const canDuplicate = computed(() => id !== 'new' && canDuplicateRecord.value && !publishBlocked.value)

const restoreBaseline = useRestoreBaseline(collection, editorRef)

const recordRoot = ref<HTMLElement | null>(null)
const { present, enabled: presenceEnabled } = usePresence({ collection, id, root: recordRoot })
const isPhone = useIsPhone()

const fieldLabels = computed(() =>
  Object.fromEntries(
    Object.entries(def.value?.fields ?? {}).flatMap(([name, field]) => {
      const label = resolveLocalized(field.label, lang.value)
      return label === undefined ? [] : [[name, label]]
    }),
  ),
)

async function onRestored() {
  await editorRef.value?.reload()
}

const publicUrl = computed(() => {
  const siteUrl = String(useRuntimeConfig().public.siteUrl ?? '').replace(/\/+$/, '')
  if (!siteUrl) return ''
  const slug = editorRef.value?.slug ?? ''
  return `${siteUrl}${localePath(slug ? `/${slug}` : '/', currentLocale.value, primaryLocale.value, prefixPrimary.value)}`
})
const otherTranslations = computed(() =>
  contentLocales.value.filter((locale) => locale !== currentLocale.value && editorRef.value?.translations?.[locale] === true),
)
const translationScope = computed(() =>
  canDeleteTranslation.value
    ? { locale: currentLocale.value, others: otherTranslations.value, defaultLocale: primaryLocale.value }
    : undefined,
)

const translationLive = computed(() => steps.active.value && workflow.value !== undefined && steps.status.value?.state === workflow.value.live)

async function onSaved(record: unknown) {
  const newId = boundaryCast<{ id?: string } | null>(record, 'json')?.id
  if (!newId || newId === id) return
  const result = await runAction(leaveEditor, {
    navigate,
    bypassGuard,
    to: `/admin/${collection}/${newId}${localeParam.value ? `?locale=${localeParam.value}` : ''}`,
  })
  toastUnexpected(deps, result)
}

useUnsavedGuard(() => editorRef.value?.dirty ?? false, () => t('editor.discardConfirm'), () => skipGuard.value)

async function toList() {
  const result = await runAction(discardRecord, { t, confirm: confirmDiscard, navigate, to: listPath.value })
  toastUnexpected(deps, result)
}

async function onDelete() {
  deleteError.value = null
  deleteConflicts.value = []
  deleteSessionExpired.value = false
  const r = await runAction(previewDeleteRecord, { deps, collection, ids: [id], capability: def.value?.capabilities.referrers })
  toastUnexpected(deps, r)
  deleteReport.value = r.ok ? (r.result ?? null) : null
  deleteOpen.value = true
}

async function confirmDelete() {
  const r = await runAction(deleteRecord, {
    deps,
    collection,
    ids: [id],
    confirmed: true,
    hasDelivery: editorRef.value?.hasDelivery ?? false,
    names: () => recordName.value || undefined,
    onReferenced: (conflictId, refs) => { deleteConflicts.value = [{ id: conflictId, refs }] },
    ops: deleteOps,
    navigate,
    bypassGuard,
    to: listPath.value,
  })
  toastUnexpected(deps, r)
  if (r.ok) deleteOpen.value = false
}

async function confirmDeleteTranslation() {
  const others = otherTranslations.value
  const target = others.includes(primaryLocale.value) ? primaryLocale.value : others[0]
  if (!target) return
  const r = await runAction(deleteTranslation, {
    deps, collection, id, locale: currentLocale.value, confirmed: true, ops: deleteOps, navigate, bypassGuard,
    expectedUpdatedAt: editorRef.value?.expectedUpdatedAt ?? null,
    onStale: () => editorRef.value?.checkFreshness(),
    to: `/admin/${collection}/${id}?locale=${target}`,
  })
  toastUnexpected(deps, r)
  if (r.ok) deleteOpen.value = false
}
</script>

<template>
  <section ref="recordRoot" class="record">
    <KestrelRecordNotFound
      v-if="unknownCollection || missing"
      :back-path="unknownCollection ? '/admin' : listPath"
      :back-label="plural"
      :unknown-collection="unknownCollection"
    />
    <KestrelRecordNotFound v-else-if="!hasCapability" :back-path="listPath" :back-label="plural" unavailable />
    <template v-else>
    <KestrelAdminBar class="record__bar">
      <template #title>
        <KestrelRecordTitle fit :heading="loading && id !== 'new' ? singular : heading" :generic="loading || !hasRecordTitle" :untitled="!loading && id !== 'new' && !hasRecordTitle" :list-path="listPath" :plural="plural" :note="loading ? '' : translationNote" />
        <KestrelPresenceStatus v-if="isPhone" :names="present" :enabled="presenceEnabled" />
      </template>
      <KestrelRecordHeaderActions
        v-if="!loading"
        :show-history="showHistory"
        :saving="saving"
        :can-undo="editorRef?.canUndo ?? false"
        :can-redo="editorRef?.canRedo ?? false"
        :can-save="canSave"
        :can-write="editorRef?.canWrite ?? false"
        :can-delete="canDelete"
        :can-duplicate="canDuplicate"
        :duplicating="duplicating"
        :deleting="deleting"
        :form-id="EDITOR_FORM_ID"
        :workflow="workflow"
        :can-publish="canPublish"
        :published="published"
        :publish-blocked="publishBlocked"
        :dirty="editorRef?.dirty ?? false"
        :behind="editorRef?.behind ?? false"
        :status="editorRef?.savedStatus"
        :saved-at="editorRef?.expectedUpdatedAt"
        :delivery-enabled="(editorRef?.deliveryEnabled ?? false) && id !== 'new'"
        :delivery="editorRef?.delivery ?? null"
        :delivery-loading="editorRef?.deliveryLoading ?? false"
        :delivery-wait="editorRef?.deliveryWait ?? null"
        :locale="editorRef?.locale"
        :public-url="publicUrl"
        :gone="editorRef?.gone ?? false"
        :can-recreate="editorRef?.canRecreate ?? false"
        :transitions="steps.active.value ? steps.views.value : undefined"
        :running="steps.running.value"
        @transition="steps.run"
        @schedule="steps.schedule"
        @history="historyOpen = true"
        @undo="editorRef?.undo()"
        @redo="editorRef?.redo()"
        @cancel="toList"
        @delete="onDelete"
        @duplicate="duplicate(id)"
        @publish="workflow && editorRef?.setStatus(workflow.live)"
        @unpublish="workflow && editorRef?.setStatus(workflow.draft)"
      >
        <template v-if="!isPhone" #status><KestrelPresenceStatus :names="present" :enabled="presenceEnabled" /></template>
      </KestrelRecordHeaderActions>
    </KestrelAdminBar>
    <KestrelWorkflowSchedules
      :schedules="steps.schedules.value"
      :action-of="steps.actionOf"
      :can-cancel="steps.canCancel"
      :busy="steps.running.value !== null"
      :failed="steps.statusFailed.value"
      @cancel="steps.cancelSchedule"
    />
    <Suspense>
      <KestrelCollectionEditor :id="id" ref="editorRef" :collection="collection" :form-id="EDITOR_FORM_ID" :locale-param="localeParam" :actions="false" status-shown @saved="onSaved" @missing="missing = true" />
      <template #fallback>
        <p class="record__loading" role="status"><KestrelUiSpinner :size="16" />{{ t('editor.loading') }}</p>
      </template>
    </Suspense>
    <KestrelWorkflowDialog
      :request="steps.request.value"
      :busy="steps.dialogBusy.value"
      :dirty="editorRef?.dirty ?? false"
      @run="steps.confirmRun"
      @schedule="steps.confirmSchedule"
      @cancel="steps.close"
    />
    <KestrelCollectionDeleteDialog
      :open="deleteOpen"
      :report="deleteReport"
      :busy="deleting"
      :error="deleteError"
      :error-tone="deleteErrorTone"
      :collection="collection"
      :conflicts="deleteConflicts"
      :translation="translationScope"
      :can-delete-all="canDeleteWhole"
      :session-expired="deleteSessionExpired"
      :present="present"
      :workflow="steps.active.value"
      :translation-live="translationLive"
      @update:open="deleteOpen = $event"
      @recheck="onDelete"
      @confirm="confirmDelete"
      @confirm-translation="confirmDeleteTranslation"
    />
    <KestrelPageHistory
      v-if="showHistory"
      :open="historyOpen"
      :collection="collection"
      :id="id"
      :locale="currentLocale"
      :can-label="canLabel"
      :can-restore="canRestore"
      :dirty="editorRef?.dirty ?? false"
      :values="editorRef?.values ?? {}"
      :restore-baseline="restoreBaseline"
      :field-keys="editorRef?.fieldKeys ?? []"
      :field-labels="fieldLabels"
      :blocks-field="editorRef?.blocksField ?? ''"
      :expected-updated-at="editorRef?.expectedUpdatedAt ?? null"
      :present="present"
      @update:open="historyOpen = $event"
      @restored="onRestored"
      @stale="editorRef?.checkFreshness()"
    />
    </template>
  </section>
</template>

<style lang="scss">
@use '../../../assets/scss/mixins';
@use '../../../assets/scss/scope' as *;

#{$root} {
  .record {
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: var(--k-bg-surface);
    @include mixins.focus-room;

    &__loading {
      display: flex;
      align-items: center;
      gap: var(--k-space-8);
      padding: var(--k-space-16) var(--k-space-12);
      border-top: var(--k-line) solid var(--k-border);
      color: var(--k-text-secondary);
    }

    &__bar {
      flex-wrap: wrap;
      gap: var(--k-space-6) var(--k-space-12);

      > .admin-bar__head {
        flex: 1 1 0;
        flex-wrap: nowrap;
        min-width: min-content;
      }

      > .admin-bar__actions {
        flex: 0 0 auto;
      }
    }

    > .editor {
      gap: 0;
    }

    .editor__notices {
      padding: var(--k-space-8) var(--k-space-12);
    }

    .editor__flat {
      padding: var(--k-space-8) var(--k-space-12) var(--k-space-16);
      border-top: var(--k-line) solid var(--k-border);
    }

    @media (max-width: 40rem) {
      > .editor {
        overflow-y: auto;
      }

      > .editor > .editor3,
      > .editor > .editor__flat {
        flex: none;
        min-height: auto;
        overflow: visible;
      }

      .editor__notices:has(.editor__limits-alert) {
        position: sticky;
        top: 0;
        z-index: 2;
        background: var(--k-bg-surface);
      }

      .editor3__switch {
        position: sticky;
        top: var(--editor-notices-h, 0px);
        z-index: 1;
        background: var(--k-bg-surface);
      }

    }

    @media (min-width: 40.0625rem) and (max-width: 999px) {
      &__bar > .admin-bar__head {
        flex-basis: 100%;
      }
    }

    @media (max-width: 999px) {
      &__bar {
        flex-wrap: wrap;
        height: auto;
        min-height: var(--k-h-bar);
        padding-block: var(--k-space-6);
        row-gap: var(--k-space-6);

        > .admin-bar__actions {
          flex: 1 1 100%;
          margin-inline-start: 0;
        }
      }
    }
  }
}
</style>
