<script setup lang="ts">
import { humanizeFieldName } from '../../../utils/humanize'
import { resolveLocalized } from '#kestrel-admin/utils/localized'
import { versionHiddenReason } from '#kestrel-admin/utils/api-failure'
import { findCollection } from '#kestrel-admin/utils/collections'
import { localePath } from '#kestrel-admin/utils/kestrel'
import type { EditorExpose } from '#kestrel-admin/utils/editor-expose'
import { discardRecord, leaveEditor } from '#kestrel-admin/actions/editor'
import type { NavigatePort } from '#kestrel-admin/actions/types'
import { toastUnexpected } from '#kestrel-admin/actions/steps/notify'
import { boundaryCast } from '#kestrel/cast'
import { confirmDiscard, useUnsavedGuard } from '#kestrel-admin/composables/useUnsavedGuard'
import { runAction } from '#kestrel-core/app/utils/actions'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { useRecordDelete } from '#kestrel-admin/composables/useRecordDelete'
import { useRecordHistory } from '#kestrel-admin/composables/useRecordHistory'
import { useFailedBlockName } from '#kestrel-admin/composables/useFailedBlockName'
import { useDuplicateRecord } from '#kestrel-admin/composables/useDuplicateRecord'
import { usePresence } from '#kestrel-admin/composables/usePresence'
import { useRestoreBaseline } from '#kestrel-admin/composables/useRestoreBaseline'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useAdminTitle } from '#kestrel-admin/composables/useAdminTitle'
import { useT } from '#kestrel-admin/composables/useT'
import { useWorkflowControls } from '#kestrel-admin/composables/useWorkflowControls'
import { useConfirmQuestion } from '#kestrel-admin/composables/useConfirmQuestion'
import { changesQuestion } from '#kestrel-admin/utils/questions'

definePageMeta({
  layout: 'admin',
  middleware: 'admin-auth',
  flush: true,
  foldRail: true,
  key: (route) => route.fullPath,
})

function firstParam(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '')
}

const route = useRoute()
const router = useRouter()
const collection = firstParam(route.params.collection)
const id = firstParam(route.params.id)

const localeParam = computed(() =>
  typeof route.query.locale === 'string' ? route.query.locale.trim() || undefined : undefined,
)

const listPath = computed(() => `/admin/${collection}${localeParam.value ? `?locale=${localeParam.value}` : ''}`)

const { t, lang } = useT()
const deps = useActionDeps()
function onLoadVersion(snapshot: Record<string, unknown>) {
  editorRef.value?.loadSnapshot(snapshot)
  deps.toast.success(t('workingCopy.loaded'))
}
const capabilities = deps.capabilities

const navigate: NavigatePort = async (d) => (d.kind === 'path' ? navigateTo(d.to) : router.replace({ query: d.query }))

const { locales: contentLocales, primary: primaryLocale, prefixPrimary } = useContentLocales()
const { schema } = useSchema()
const def = computed(() => findCollection(schema.value, collection) ?? null)
const missing = ref(false)
const unknownCollection = computed(() => schema.value !== null && def.value === null)
const hasCapability = computed(() => capabilities.hasVerb(collection, id === 'new' ? 'create' : 'readAny'))
const workflow = computed(() => def.value?.workflow)
const singular = computed(
  () => resolveLocalized(def.value?.label?.singular, lang.value) ?? humanizeFieldName(collection),
)
const plural = computed(() => resolveLocalized(def.value?.label?.plural, lang.value) ?? humanizeFieldName(collection))

const newTitle = computed(
  () => resolveLocalized(def.value?.label?.new, lang.value) ?? t('editor.newRecord', { collection: singular.value }),
)

const EDITOR_FORM_ID = 'record-editor'
const editorRef = ref<EditorExpose | null>(null)
const saving = computed(() => editorRef.value?.saving ?? false)
const canSave = computed(() => editorRef.value?.canSave ?? false)

const recordName = computed(() => editorRef.value?.recordTitle?.trim() || editorRef.value?.primaryTitle?.trim() || '')
const hasRecordTitle = computed(() => id !== 'new' && recordName.value !== '')
const loading = computed(() => editorRef.value === null)
const heading = computed(() =>
  id === 'new' ? newTitle.value : hasRecordTitle.value ? recordName.value : t('common.untitled'),
)

useAdminTitle(() =>
  unknownCollection.value || missing.value
    ? plural.value
    : loading.value && id !== 'new'
      ? singular.value
      : heading.value,
)

const borrowedTitle = computed(() => {
  const editor = editorRef.value
  if (!editor || id === 'new' || editor.recordTitle.trim() || !editor.primaryTitle.trim()) return undefined
  return { locale: editor.primaryLocale, translated: !editor.missingTranslation }
})

const published = computed(() => workflow.value !== undefined && editorRef.value?.savedStatus === workflow.value.live)
const canPublish = computed(() => workflow.value !== undefined && id !== 'new' && (editorRef.value?.canWrite ?? false))

const stepping = computed(() => {
  const next = editorRef.value?.stepping
  return next ? (next === workflow.value?.live ? ('publish' as const) : ('unpublish' as const)) : null
})

const publishBlocked = computed(() => editorRef.value?.missingTranslation === true)

const steps = useWorkflowControls({
  collection: def,
  id,
  locale: () => editorRef.value?.locale ?? localeParam.value ?? primaryLocale.value,
  editor: () => editorRef.value,
})
watch(
  () => [editorRef.value?.locale, def.value?.name, editorRef.value?.workflowSync] as const,
  () => {
    void steps.reload()
  },
  { immediate: true },
)

const skipGuard = ref(false)
const bypassGuard = () => {
  skipGuard.value = true
}
const stopSkipping = router.afterEach(() => {
  skipGuard.value = false
})
onUnmounted(stopSkipping)

const {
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
} = useRecordDelete({
  collection,
  id,
  navigate,
  bypassGuard,
  listPath: () => listPath.value,
  referrers: () => def.value?.capabilities.referrers,
  referrersMany: () => def.value?.capabilities.referrersMany,
  editor: () => editorRef.value,
  recordName: () => recordName.value,
  locale: () => currentLocale.value,
  primary: () => primaryLocale.value,
  others: () => otherTranslations.value,
})

const canDeleteWhole = computed(() => id !== 'new' && capabilities.hasVerb(collection, 'delete'))
const canDeleteTranslation = computed(
  () =>
    def.value?.translatable === true &&
    def.value?.mode === 'multi' &&
    id !== 'new' &&
    capabilities.hasVerb(collection, 'deleteTranslation') &&
    editorRef.value?.stored?.[currentLocale.value] === true,
)
const canDelete = computed(() => canDeleteWhole.value || canDeleteTranslation.value)
const currentLocale = computed(() => editorRef.value?.locale ?? localeParam.value ?? primaryLocale.value)

const { historyOpen, showHistory, canLabel, canRestore, fieldLabels, onRestored } = useRecordHistory({
  collection,
  id,
  def,
  editor: () => editorRef.value,
})

const {
  duplicating,
  canDuplicate: canDuplicateRecord,
  duplicate,
} = useDuplicateRecord(() => collection, {
  locale: () => currentLocale.value,
  dirty: () => editorRef.value?.dirty ?? false,
  bypassGuard,
})
const canDuplicate = computed(
  () => id !== 'new' && canDuplicateRecord.value && editorRef.value?.translations?.[currentLocale.value] !== false,
)

const blockName = useFailedBlockName(() => editorRef.value)
const restoreBaseline = useRestoreBaseline(collection, editorRef)

const recordRoot = ref<HTMLElement | null>(null)
const { present } = usePresence({ collection, id, root: recordRoot })

const publicUrl = computed(() => {
  const siteUrl = String(useRuntimeConfig().public.siteUrl ?? '').replace(/(?<!\/)\/+$/, '')
  if (!siteUrl) return ''
  const served = editorRef.value?.delivery?.find((entry) => entry.locale === currentLocale.value)
  if (served?.path && served.failedPath && served.path !== served.failedPath) return `${siteUrl}${served.path}`
  const slug = editorRef.value?.slug ?? ''
  return `${siteUrl}${localePath(slug ? `/${slug}` : '/', currentLocale.value, primaryLocale.value, prefixPrimary.value)}`
})
const otherStored = computed(() =>
  contentLocales.value.filter((locale) => locale !== currentLocale.value && editorRef.value?.stored?.[locale] === true),
)
const otherTranslations = computed(() => {
  const there = contentLocales.value.filter(
    (locale) => locale !== currentLocale.value && editorRef.value?.translations?.[locale] === true,
  )
  return there.length === 0 && editorRef.value?.translations?.[currentLocale.value] !== true ? otherStored.value : there
})
const translationScope = computed(() =>
  canDeleteTranslation.value
    ? {
        locale: currentLocale.value,
        others: otherTranslations.value,
        begun: otherStored.value.filter((locale) => !otherTranslations.value.includes(locale)),
        defaultLocale: primaryLocale.value,
      }
    : undefined,
)

const translationLive = computed(
  () => steps.active.value && workflow.value !== undefined && steps.status.value?.state === workflow.value.live,
)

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

useUnsavedGuard(
  () => editorRef.value?.hasUnsavedInput() ?? false,
  () => changesQuestion(t, recordName.value || undefined, editorRef.value?.leaveText()),
  { skip: () => skipGuard.value, written: true },
)

const ask = useConfirmQuestion()

async function toList() {
  const result = await runAction(discardRecord, { t, confirm: () => confirmDiscard(ask), navigate, to: listPath.value })
  toastUnexpected(deps, result)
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
          <KestrelRecordTitle
            fit
            :heading="loading && id !== 'new' ? singular : heading"
            :generic="loading || !hasRecordTitle"
            :untitled="!loading && id !== 'new' && !hasRecordTitle"
            :list-path="listPath"
            :plural="plural"
            :borrowed="borrowedTitle"
          />
        </template>
        <KestrelRecordHeaderActions
          v-if="!loading"
          :collection="collection"
          :record-id="id"
          :show-history="showHistory"
          :saving="saving"
          :can-undo="editorRef?.canUndo ?? false"
          :can-redo="editorRef?.canRedo ?? false"
          :can-save="canSave"
          :can-write="editorRef?.canWrite ?? false"
          :can-delete="canDelete"
          :delete-blocked="def?.versionHidden === true ? versionHiddenReason(t) : undefined"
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
          :state-word="steps.stateWord.value"
          :saved-at="editorRef?.expectedUpdatedAt"
          :never-saved="id === 'new'"
          :delivery-enabled="(editorRef?.deliveryEnabled ?? false) && id !== 'new'"
          :delivery="editorRef?.delivery ?? null"
          :delivery-loading="editorRef?.deliveryLoading ?? false"
          :delivery-failure="editorRef?.deliveryFailure ?? null"
          :redirected="editorRef?.redirected ?? null"
          :delivery-wait="editorRef?.deliveryWait ?? null"
          :locale="editorRef?.locale"
          :block-name="blockName"
          :address-field="editorRef?.addressField"
          @show-block="editorRef?.showBlock($event)"
          @show-place="editorRef?.showPlace($event)"
          @retried="editorRef?.followRetry()"
          @recheck="editorRef?.recheckDelivery()"
          :public-url="publicUrl"
          :gone="editorRef?.gone ?? false"
          :not-stored="editorRef?.notStored ?? false"
          :can-recreate="editorRef?.canRecreate ?? false"
          :transitions="steps.active.value ? steps.views.value : undefined"
          :running="steps.running.value"
          :copy="editorRef?.workingCopy"
          :saves-copy="editorRef?.writesWorkingCopy ?? false"
          :stepping="stepping"
          @apply="editorRef?.applyWorkingCopy()"
          @discard="editorRef?.askDiscardWorkingCopy()"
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
        />
      </KestrelAdminBar>
      <KestrelWorkflowSchedules
        :schedules="steps.schedules.value"
        :action-of="steps.actionOf"
        :can-cancel="steps.canCancel"
        :busy="steps.running.value !== null"
        :failure="steps.statusFailure.value"
        :locale="def?.translatable ? steps.status.value?.locale : undefined"
        @cancel="steps.cancelSchedule"
      />
      <Suspense>
        <KestrelCollectionEditor
          :id="id"
          ref="editorRef"
          class="editor--record"
          :collection="collection"
          :form-id="EDITOR_FORM_ID"
          :locale-param="localeParam"
          :actions="false"
          :present="present"
          status-shown
          @saved="onSaved"
          @missing="missing = true"
        />
        <template #fallback>
          <KestrelUiLoadingText class="record__loading">{{ t('editor.loading') }}</KestrelUiLoadingText>
        </template>
      </Suspense>
      <KestrelWorkflowDialog
        :request="steps.request.value"
        :name="recordName || undefined"
        :blocked="steps.blocked.value"
        :busy="steps.dialogBusy.value"
        :dirty="editorRef?.dirty ?? false"
        @run="steps.confirmRun"
        @without-input="(comment: string) => steps.confirmRun(comment, true)"
        @schedule="steps.confirmSchedule"
        @cancel="steps.close"
      />
      <KestrelCollectionDeleteDialog
        :open="deleteOpen"
        :report="deleteReport"
        :changed="deleteChanged"
        :facts="deleteFacts"
        :busy="deleting"
        :error="deleteError"
        :error-tone="deleteErrorTone"
        :collection="collection"
        :name="hasRecordTitle ? recordName : undefined"
        :conflicts="deleteConflicts"
        :translation="translationScope"
        :can-delete-all="canDeleteWhole"
        :session-expired="deleteSessionExpired"
        :present="present"
        :workflow="steps.active.value"
        :translation-live="translationLive"
        @update:open="deleteOpen = $event"
        @recheck="onDelete"
        @retry-pause="recheckDelete"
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
        :expected-updated-at="editorRef?.expectedUpdatedAt ?? (def?.versionHidden ? null : undefined)"
        :present="present"
        :into-copy="editorRef?.writesWorkingCopy ?? false"
        @load="onLoadVersion"
        @update:open="historyOpen = $event"
        @restored="onRestored"
        @stale="editorRef?.checkFreshness()"
      />
    </template>
  </section>
</template>

<style lang="scss">
@use '../../../assets/scss/editor-frame';
@use '../../../assets/scss/mixins';
@use '../../../assets/scss/scope' as *;

#{$root} {
  .record {
    @include editor-frame.record-view;

    &__loading {
      padding: var(--k-space-16) var(--k-space-12);
    }

    &__bar {
      flex-wrap: wrap;
      gap: var(--k-space-6) var(--k-space-8);

      > .admin-bar__head {
        flex: 1 1 0;
        flex-wrap: nowrap;
        min-width: min-content;
      }

      > .admin-bar__actions {
        flex: 0 0 auto;
      }

      &[data-tight] .record-title__back {
        justify-content: center;
        min-inline-size: var(--k-h-target-min);
      }

      &[data-tight] .record-title__back-text,
      &[data-tight] .record-title__sep {
        @include mixins.sr-only;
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
