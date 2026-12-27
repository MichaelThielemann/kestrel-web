<script setup lang="ts">
import { versionHiddenText } from '../utils/api-failure'
import { isUnworded } from '../utils/display-text'
import { usePageHistory } from '../composables/usePageHistory'
import { statusChoices } from '../utils/workflow-status'
import { fieldNames, hasRestoreGap, restoreConsequences, type RestoreBaseline } from '../utils/revision-restore'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useCollections } from '#kestrel-admin/composables/useCollections'
import { useLoadRetry } from '#kestrel-admin/composables/useLoadRetry'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  open: boolean
  collection: string
  id: string
  locale: string
  canLabel: boolean
  canRestore: boolean
  dirty: boolean
  values: Record<string, unknown>
  restoreBaseline: RestoreBaseline
  fieldKeys: readonly string[]
  fieldLabels: Record<string, string>
  blocksField: string
  expectedUpdatedAt: number | null | undefined
  present?: readonly string[]
  intoCopy?: boolean
}>()
const emit = defineEmits<{
  'update:open': [boolean]
  restored: []
  stale: []
  load: [snapshot: Record<string, unknown>]
}>()

const { t } = useT()

const locale = computed(() => props.locale)
const fieldLabels = computed(() => props.fieldLabels)
const history = usePageHistory({
  collection: props.collection,
  id: props.id,
  locale,
  fieldLabels,
  blocksField: () => props.blocksField,
  onRestored: () => emit('restored'),
  expectedUpdatedAt: () => props.expectedUpdatedAt,
  onStale: () => emit('stale'),
  saved: () => props.restoreBaseline,
  online: () => {
    const { workflow, savedValues } = props.restoreBaseline
    return !workflow || savedValues[workflow.field] === workflow.live
  },
})

const tab = ref<'versions' | 'status'>('versions')
const tabs = computed(() => [
  { id: 'versions', label: t('workflow.versionsTab') },
  { id: 'status', label: t('workflow.historyTab') },
])
function selectTab(id: string): void {
  if (id === 'versions' || id === 'status') tab.value = id
}

const report = computed(() => history.detail.value?.restore)
const { collections } = useCollections()
const def = computed(() => collections.value.find((c) => c.name === props.collection))
const choices = computed(() => (def.value ? statusChoices(def.value, t) : []))
const statusHistory = computed(() => (def.value?.workflowHistory === undefined ? undefined : def.value))
const droppedNames = computed(() => fieldNames(report.value?.dropped, props.fieldLabels))
const missingNames = computed(() => fieldNames(report.value?.missing, props.fieldLabels))
const showGap = computed(() => hasRestoreGap(report.value))

const consequences = computed(() =>
  restoreConsequences(history.detail.value?.snapshot ?? null, props.restoreBaseline, props.locale),
)

const confirmOpen = ref(false)
const restoreBlocked = computed(() =>
  props.expectedUpdatedAt === null ? versionHiddenText(t) : confirmOpen.value ? null : history.restoreBlocked.value,
)
const offlineChange = computed(() =>
  consequences.value.some((consequence) => consequence.kind === 'status' && consequence.change === 'offline'),
)

watch(confirmOpen, history.clearRestoreFailure)

const refused = computed(
  () => history.restoreRefused.value || (history.restoreWarning.value && !!history.restoreError.value),
)

const confirmVariant = computed(() => {
  if (props.dirty) return 'danger-primary'
  return offlineChange.value && !props.intoCopy ? 'danger' : 'primary'
})

const cancelId = useId()
function focusCancel(e: Event) {
  e.preventDefault()
  document.getElementById(cancelId)?.focus()
}
watch(
  () => refused.value && !history.busy.value,
  async (settled) => {
    if (!settled) return
    await nextTick()
    document.getElementById(cancelId)?.focus()
  },
)

const { formatDateTime } = useAdminFormat()
const compareOptions = computed(() =>
  history.items.value
    .filter((item) => item.id !== history.selectedId.value && !item.skipped)
    .map((item) => ({
      value: item.id,
      label: item.label ? `${formatDateTime(item.createdAt)} · ${item.label}` : formatDateTime(item.createdAt),
    })),
)
const compareSummary = computed(() => history.items.value.find((item) => item.id === history.compareId.value) ?? null)
const against = computed(() => (history.compareId.value === null ? 'editor' : 'version'))
const comparedValues = computed(() =>
  against.value === 'editor' ? props.values : (history.compareDetail.value?.snapshot ?? {}),
)
const comparedEmptyValues = computed(() => (against.value === 'editor' ? props.restoreBaseline.emptyValues : undefined))
const fieldDefs = computed(() => def.value?.fields ?? {})
const selectedDate = computed(() => (history.selected.value ? formatDateTime(history.selected.value.createdAt) : ''))
const comparedDate = computed(() =>
  compareSummary.value ? formatDateTime(compareSummary.value.createdAt) : t('revisions.differencesEditor'),
)

const differencesOpen = ref(false)
const previewOpen = ref(false)
watch(
  () => history.selectedId.value,
  () => {
    differencesOpen.value = false
    previewOpen.value = false
  },
)

const selectedRow = computed(
  () => history.layout.value.rows.find((row) => row.revision.id === history.selectedId.value) ?? null,
)

watch(
  () => [props.open, props.locale] as const,
  ([open]) => {
    if (open) void history.reload()
  },
  { immediate: true },
)

const details = ref<{ focusTitle: () => void } | null>(null)
const versionsRetry = useLoadRetry(history.reload, () => history.error.value !== null, details)
const compareRetry = useLoadRetry(
  () => history.compareWith(history.compareId.value),
  () => history.compareError.value !== null,
  details,
)
const recovered = computed(() => versionsRetry.recovered.value || compareRetry.recovered.value)

async function onRestore(): Promise<void> {
  const revisionId = history.selectedId.value
  if (!revisionId) return
  if (props.intoCopy) {
    const snapshot = history.detail.value?.snapshot
    if (!snapshot) return
    emit('load', snapshot)
    confirmOpen.value = false
    emit('update:open', false)
    return
  }
  const ok = await history.restore(revisionId)
  if (ok) confirmOpen.value = false
}

async function onLabel(label: string | null): Promise<void> {
  const revisionId = history.selectedId.value
  if (!revisionId) return
  await history.saveLabel(revisionId, label)
}
</script>

<template>
  <KestrelUiDialog
    :open="open"
    size="screen"
    :title="t('revisions.title')"
    :locked="history.busy.value"
    @update:open="emit('update:open', $event)"
  >
    <template #help>{{
      statusHistory && tab === 'status'
        ? t('revisions.statusIntro')
        : t(intoCopy ? 'workingCopy.historyIntro' : 'revisions.intro')
    }}</template>
    <KestrelUiTabList
      v-if="statusHistory"
      class="page-history__tabs"
      :tabs="tabs"
      :model-value="tab"
      id-prefix="history"
      :label="t('revisions.title')"
      @update:model-value="selectTab"
    />
    <div
      v-if="statusHistory"
      id="history-panel-status"
      role="tabpanel"
      aria-labelledby="history-tab-status"
      class="page-history__status"
      :hidden="tab !== 'status'"
    >
      <KestrelWorkflowHistory :collection="statusHistory" :id="id" :locale="locale" :open="open && tab === 'status'" />
    </div>
    <div
      v-show="tab === 'versions'"
      id="history-panel-versions"
      class="page-history"
      :role="statusHistory ? 'tabpanel' : undefined"
      :aria-labelledby="statusHistory ? 'history-tab-versions' : undefined"
    >
      <div class="page-history__tree">
        <p v-if="history.loading.value && !history.loadFailed.value" class="page-history__muted">
          {{ t('revisions.loading') }}
        </p>
        <KestrelUiAlert v-else-if="history.error.value" variant="error">
          <KestrelUiMessageLines :text="history.error.value" />
          <template v-if="history.loadFailed.value" #actions
            ><KestrelUiButton
              type="button"
              variant="secondary"
              size="sm"
              icon="rotate-cw"
              :loading="history.loading.value"
              @click="versionsRetry.reload"
              >{{ t('common.retry') }}</KestrelUiButton
            ></template
          >
        </KestrelUiAlert>
        <KestrelUiEmptyState
          v-else-if="history.items.value.length === 0"
          icon="history"
          :title="t('revisions.empty')"
          :description="t('revisions.emptyHint')"
        />
        <KestrelPageHistoryTree
          v-else
          :layout="history.layout.value"
          :selected-id="history.selectedId.value"
          :has-more="history.hasMore.value"
          :loading-more="history.loadingMore.value"
          :busy="history.busy.value"
          @select="history.select"
          @load-more="history.loadMore"
        />
      </div>
      <div class="page-history__details">
        <KestrelUiLiveStatus :message="recovered" />
        <KestrelPageHistoryDetails
          ref="details"
          :summary="history.selected.value"
          :detail="history.detail.value"
          :loading="history.detailLoading.value"
          :busy="history.busy.value"
          :is-head="selectedRow?.head ?? false"
          :branch="selectedRow?.branch ?? 1"
          :can-label="canLabel"
          :status-choices="choices"
          :can-restore="canRestore"
          :dirty="dirty"
          :values="comparedValues"
          :empty-values="comparedEmptyValues"
          :field-defs="fieldDefs"
          :against="against"
          :compare-options="compareOptions"
          :compare-id="history.compareId.value"
          :compare-loading="history.compareLoading.value"
          :compare-error="history.compareError.value"
          :can-preview="!!blocksField"
          :partial="def?.partial"
          @compare-to="history.compareWith"
          @retry-compare="compareRetry.reload"
          @show-diff="differencesOpen = true"
          @preview="previewOpen = true"
          :field-keys="fieldKeys"
          :field-labels="fieldLabels"
          :blocks-field="blocksField"
          :dropped-fields="droppedNames"
          :missing-fields="missingNames"
          :restore-blocked="restoreBlocked"
          :into-copy="intoCopy"
          @restore="confirmOpen = true"
          @label="onLabel"
        />
      </div>
    </div>

    <KestrelUiDialog
      :open="differencesOpen"
      nested
      size="xl"
      :title="t('revisions.differencesTitle')"
      @update:open="differencesOpen = $event"
    >
      <KestrelPageHistoryCompare
        v-if="history.detail.value"
        :snapshot="history.detail.value.snapshot ?? null"
        :values="comparedValues"
        :empty-values="comparedEmptyValues"
        :field-keys="fieldKeys"
        :field-labels="fieldLabels"
        :field-defs="fieldDefs"
        :blocks-field="blocksField"
        :against="against"
        :locale="locale"
        :from-label="selectedDate"
        :to-label="comparedDate"
      />
      <template #footer>
        <KestrelUiButton variant="secondary" @click="differencesOpen = false">{{ t('common.close') }}</KestrelUiButton>
      </template>
    </KestrelUiDialog>

    <KestrelUiDialog
      :open="previewOpen"
      nested
      size="screen"
      :title="t('revisions.previewTitle', { date: selectedDate })"
      @update:open="previewOpen = $event"
    >
      <KestrelPageHistoryPreview
        v-if="previewOpen && history.detail.value"
        :revision-id="history.detail.value.id"
        :document-id="id"
        :collection="collection"
        :locale="locale"
        :blocks-field="blocksField"
        :field-keys="fieldKeys"
        :snapshot="history.detail.value.snapshot ?? null"
      />
      <template #footer>
        <KestrelUiButton variant="secondary" @click="previewOpen = false">{{ t('common.close') }}</KestrelUiButton>
      </template>
    </KestrelUiDialog>

    <KestrelUiDialog
      :open="confirmOpen"
      nested
      :title="
        refused
          ? t('revisions.restoreRefusedTitle')
          : t(intoCopy ? 'workingCopy.loadRevisionTitle' : 'revisions.confirmTitle')
      "
      :locked="history.busy.value"
      @update:open="confirmOpen = $event"
      @open-auto-focus="focusCancel"
    >
      <KestrelUiAlert
        v-if="refused"
        :variant="history.restoreError.value && isUnworded(history.restoreError.value) ? 'error' : 'warning'"
        ><KestrelUiMessageLines :text="history.restoreError.value"
      /></KestrelUiAlert>
      <div v-else class="ui-dialog__stack">
        <KestrelPresenceNote :names="present ?? []" :collection="collection" />
        <p>{{ t(intoCopy ? 'workingCopy.loadRevisionExplainer' : 'revisions.confirmBody') }}</p>
        <p v-if="def?.partial">{{ t('revisions.partialRestore') }}</p>
        <KestrelPageHistoryConsequences v-if="!intoCopy" :consequences="consequences" :field-labels="fieldLabels" />
        <KestrelUiAlert v-if="showGap" variant="warning">
          <p v-if="droppedNames.length" class="page-history__gap">
            {{ t('revisions.droppedFields', { fields: droppedNames.join(', ') }) }}
          </p>
          <p v-if="missingNames.length" class="page-history__gap">
            {{ t('revisions.missingFields', { fields: missingNames.join(', ') }) }}
          </p>
        </KestrelUiAlert>
        <KestrelUiAlert v-if="dirty" variant="warning">{{
          t(intoCopy ? 'workingCopy.loadRevisionDirty' : 'revisions.restoreDirtyWarning')
        }}</KestrelUiAlert>
        <KestrelUiAlert v-if="history.restoreError.value" variant="error"
          ><KestrelUiMessageLines :text="history.restoreError.value"
        /></KestrelUiAlert>
      </div>
      <template #footer>
        <KestrelUiButton v-if="refused" :id="cancelId" variant="secondary" @click="confirmOpen = false">{{
          t('common.close')
        }}</KestrelUiButton>
        <template v-else>
          <KestrelUiDialogCancel
            :id="cancelId"
            :label="dirty ? t('ask.changes.keep') : undefined"
            :disabled="history.busy.value"
            @cancel="confirmOpen = false"
          />
          <KestrelUiButton :variant="confirmVariant" :loading="history.busy.value" @click="onRestore">{{
            t(intoCopy ? 'workingCopy.loadRevision' : 'revisions.restoreAction')
          }}</KestrelUiButton>
        </template>
      </template>
    </KestrelUiDialog>
  </KestrelUiDialog>
</template>

<style lang="scss" scoped>
@use '../assets/scss/mixins' as mixins;

.page-history__tabs {
  margin-block-end: var(--k-space-12);
}
.page-history__status {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
}
.page-history {
  display: grid;
  grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
  gap: var(--k-space-16);
  flex: 1 1 auto;
  min-height: 0;
}
.page-history__tree {
  display: flex;
  flex-direction: column;
  min-height: 0;
  min-width: 0;
  border-inline-end: 1px solid var(--k-border);
  padding-inline-end: var(--k-space-10);
}
.page-history__details {
  @include mixins.focus-room;
  min-width: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
}
.page-history__gap {
  margin: 0;
}
.page-history__muted {
  margin: 0;
  color: var(--k-text-secondary);
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);
}
@media (max-width: 48rem) {
  .page-history {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto auto;
    flex: 0 0 auto;
    min-height: auto;
  }
  .page-history__details {
    overflow-y: visible;
  }
  .page-history__tree {
    border-inline-end: 0;
    padding-inline-end: 0;
    border-block-end: 1px solid var(--k-border);
    padding-block-end: var(--k-space-8);
  }
}
</style>
