<script setup lang="ts">
import { LENGTH_LIMITS } from '@michaelthielemann/kestrel-contracts/helpers/length-limits'
import { useUnsavedInput } from '#kestrel-admin/composables/useUnsavedInput'
import type { RevisionDetail, RevisionSummary } from '#kestrel-admin/types/api'
import type { DisplayText } from '../utils/display-text'
import { useRevisionComparison, type ComparisonTarget } from '../composables/useRevisionComparison'
import { revisionAuthorName } from '../utils/revision-author'
import { statusLabel, type StatusChoice } from '../utils/workflow-status'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { typedText } from '../utils/typed-names'
import { useCorrectedInput } from '#kestrel-admin/composables/useCorrectedInput'
import { useTextLimit } from '#kestrel-admin/composables/useTextLimit'
import { useT } from '#kestrel-admin/composables/useT'
import type { SerializedField } from '#kestrel-admin/types/kestrel'

const props = defineProps<{
  summary: RevisionSummary | null
  detail: RevisionDetail | null
  loading: boolean
  busy: boolean
  isHead: boolean
  branch: number
  canLabel: boolean
  canRestore: boolean
  dirty: boolean
  values: Record<string, unknown>
  emptyValues?: Record<string, unknown>
  fieldKeys: readonly string[]
  blocksField: string
  fieldLabels: Record<string, string>
  statusChoices: readonly StatusChoice[]
  droppedFields: readonly string[]
  missingFields: readonly string[]
  restoreBlocked?: DisplayText | null
  intoCopy?: boolean
  fieldDefs?: Record<string, SerializedField>
  against?: ComparisonTarget
  compareOptions?: { label: string; value: string }[]
  compareId?: string | null
  compareLoading?: boolean
  compareError?: DisplayText | null
  canPreview?: boolean
  partial?: boolean
}>()
const emit = defineEmits<{
  restore: []
  label: [string | null]
  compareTo: [string | null]
  retryCompare: [Event]
  showDiff: []
  preview: []
}>()

const { t, lang } = useT()
const { formatSize } = useAdminFormat()

const { formatDateTime } = useAdminFormat()

const labelDraft = ref('')
const {
  note: labelNote,
  leave: leaveLabel,
  settle: settleLabel,
  clear: clearLabelNote,
} = useCorrectedInput(labelDraft, typedText)
watch(
  () => props.summary?.id,
  () => {
    labelDraft.value = props.summary?.label ?? ''
    clearLabelNote()
  },
  { immediate: true },
)

const {
  counter: labelCounter,
  warning: labelWarning,
  over: labelTooLong,
  spoken: labelSpoken,
} = useTextLimit(
  () => labelDraft.value,
  () => LENGTH_LIMITS.versionName,
  () => t('revisions.labelField'),
)
const statusHidden = computed(() => props.partial === true && props.statusChoices.length === 0)

const labelDirty = computed(() => labelDraft.value !== (props.summary?.label ?? ''))
const labelLocked = computed(() => {
  if (props.busy) return undefined
  if (!labelDirty.value) return t('editor.noChangesToSave')
  return labelTooLong.value ? t('input.textTooLong') : undefined
})

const { diff, changedFields, absentFields, equalButAbsent, blockEntries, aliasEntries } = useRevisionComparison({
  snapshot: () => props.detail?.snapshot ?? null,
  values: () => props.values,
  emptyValues: () => props.emptyValues,
  fieldKeys: () => props.fieldKeys,
  fieldLabels: () => props.fieldLabels,
  fieldDefs: () => props.fieldDefs ?? {},
  blocksField: () => props.blocksField,
  against: () => props.against ?? 'editor',
  locale: () => props.summary?.locale,
})

const comparingVersions = computed(() => (props.against ?? 'editor') === 'version')
const EDITOR_CHOICE = '\u0000editor'
const choices = computed(() => [
  { label: t('revisions.compareEditor'), value: EDITOR_CHOICE },
  ...(props.compareOptions ?? []),
])
const chosen = computed({
  get: () => props.compareId ?? EDITOR_CHOICE,
  set: (value: string | null) => emit('compareTo', value === null || value === EDITOR_CHOICE ? null : value),
})
const busyCompare = computed(() => props.loading || !!props.compareLoading)

function onLabel(): void {
  settleLabel()
  emit('label', labelDraft.value === '' ? null : labelDraft.value)
}

useUnsavedInput(() => labelDirty.value)

const title = ref<HTMLElement | null>(null)
defineExpose({ focusTitle: () => title.value?.focus() })
</script>

<template>
  <div class="history-details">
    <KestrelUiEmptyState v-if="!summary" :title="t('revisions.selectHint')" />
    <template v-else>
      <h3 ref="title" class="history-details__title" tabindex="-1">{{ formatDateTime(summary.createdAt) }}</h3>
      <KestrelUiFactList>
        <dt>{{ t('revisions.author') }}</dt>
        <dd>{{ revisionAuthorName(t, summary.author) }}</dd>
        <dt>{{ t('revisions.kind') }}</dt>
        <dd>{{ summary.kind === 'restore' ? t('revisions.kindRestore') : t('revisions.kindSave') }}</dd>
        <dt>{{ t('revisions.branch') }}</dt>
        <dd>
          {{ t('revisions.branchN', { n: branch })
          }}<template v-if="isHead"> · {{ t('revisions.headMarker') }}</template>
        </dd>
        <template v-if="!statusHidden">
          <dt>{{ t('revisions.status') }}</dt>
          <dd class="history-details__status">
            <KestrelUiBadge v-if="summary.status || summary.live" :variant="summary.live ? 'success' : 'muted'">{{
              summary.status ? statusLabel(statusChoices, summary.status, lang) : t('revisions.liveMarker')
            }}</KestrelUiBadge>
            <KestrelUiEmptyText v-else as="span" />
          </dd>
        </template>
        <template v-if="summary.bytes !== undefined">
          <dt>{{ t('revisions.size') }}</dt>
          <dd>{{ formatSize(summary.bytes) }}</dd>
        </template>
        <dt>{{ t('revisions.locale') }}</dt>
        <dd>{{ summary.locale.toUpperCase() }}</dd>
      </KestrelUiFactList>

      <p v-if="partial" class="history-details__muted">{{ t('revisions.partial') }}</p>
      <KestrelUiAlert v-if="summary.skipped" variant="warning">{{ t('revisions.skippedNotice') }}</KestrelUiAlert>
      <KestrelUiAlert v-if="droppedFields.length || missingFields.length" variant="warning">
        <template #title>{{ t('revisions.gapTitle') }}</template>
        <p v-if="droppedFields.length" class="history-details__gap">
          {{ t('revisions.droppedFields', { fields: droppedFields.join(', ') }) }}
        </p>
        <p v-if="missingFields.length" class="history-details__gap">
          {{ t('revisions.missingFields', { fields: missingFields.join(', ') }) }}
        </p>
      </KestrelUiAlert>

      <section class="history-details__section">
        <KestrelSectionLabel :label="comparingVersions ? t('revisions.compareHeading') : t('revisions.diffHeading')" />
        <KestrelUiField v-if="choices.length > 1" :label="t('revisions.compareWith')" class="history-details__compare">
          <template #default="f">
            <KestrelUiSelect v-model="chosen" :options="choices" :disabled="busy" v-bind="f" />
          </template>
        </KestrelUiField>
        <p v-if="loading || (compareLoading && !compareError)" class="history-details__muted" role="status">
          {{ t(compareLoading ? 'revisions.compareLoading' : 'revisions.loadingDetail') }}
        </p>
        <KestrelUiAlert v-else-if="compareError" variant="error">
          <KestrelUiMessageLines :text="compareError" />
          <template #actions
            ><KestrelUiButton
              type="button"
              variant="secondary"
              size="sm"
              icon="rotate-cw"
              :loading="compareLoading"
              @click="emit('retryCompare', $event)"
              >{{ t('common.retry') }}</KestrelUiButton
            ></template
          >
        </KestrelUiAlert>
        <p v-else-if="!diff" class="history-details__muted">{{ t('revisions.noSnapshot') }}</p>
        <p v-else-if="equalButAbsent" class="history-details__muted">
          {{ t(comparingVersions ? 'revisions.compareEqualExcept' : 'revisions.diffEqualExcept') }}
        </p>
        <p v-else-if="diff.equal" class="history-details__muted">
          {{ t(comparingVersions ? 'revisions.compareEqual' : 'revisions.diffEqual') }}
        </p>
        <template v-else>
          <p v-if="changedFields.length" class="history-details__diff">
            {{ t('revisions.diffFields', { fields: changedFields.join(', ') }) }}
          </p>
          <ul v-if="aliasEntries.length" class="history-details__blocks">
            <li v-for="entry in aliasEntries" :key="entry.key">{{ entry.text }}</li>
          </ul>
          <p v-if="diff.blocksBefore !== diff.blocksAfter" class="history-details__diff">
            {{
              t(comparingVersions ? 'revisions.compareBlockCount' : 'revisions.diffBlockCount', {
                before: diff.blocksBefore,
                after: diff.blocksAfter,
              })
            }}
          </p>
          <p v-if="diff.blockContentChanged" class="history-details__diff">{{ t('revisions.diffBlockContent') }}</p>
          <ul v-if="blockEntries.length" class="history-details__blocks">
            <li v-for="entry in blockEntries" :key="entry.key">{{ entry.text }}</li>
          </ul>
          <ul v-else-if="diff.blocks.length" class="history-details__blocks">
            <li v-for="change in diff.blocks" :key="change.type">
              {{ t('revisions.diffBlockType', { type: change.type, before: change.before, after: change.after }) }}
            </li>
          </ul>
        </template>
        <template v-if="diff && !loading && !compareLoading && !compareError">
          <p v-if="absentFields.here" class="history-details__muted">
            {{ t('revisions.fieldsNotInVersion', { fields: absentFields.here }) }}
          </p>
          <p v-if="absentFields.other" class="history-details__muted">
            {{ t('revisions.fieldsNotInOther', { fields: absentFields.other }) }}
          </p>
        </template>
        <div class="history-details__buttons">
          <KestrelUiButton
            variant="secondary"
            size="sm"
            icon="columns"
            :disabled="busyCompare || !!compareError || !diff || (diff.equal && !equalButAbsent)"
            @click="emit('showDiff')"
            >{{ t('revisions.showDifferences') }}</KestrelUiButton
          >
          <KestrelUiButton
            v-if="canPreview"
            variant="secondary"
            size="sm"
            icon="eye"
            :disabled="loading || !detail?.snapshot"
            @click="emit('preview')"
            >{{ t('revisions.previewAction') }}</KestrelUiButton
          >
        </div>
      </section>

      <section v-if="canLabel" class="history-details__section">
        <KestrelUiField
          class="history-details__label"
          :label="t('revisions.labelField')"
          :hint="t('revisions.labelHint')"
          :note="labelNote"
          :counter="labelCounter"
          :warning="labelWarning"
          :counter-warning="labelTooLong"
        >
          <template #default="f">
            <KestrelUiTextInput v-model="labelDraft" :disabled="busy" v-bind="f" @change="leaveLabel" />
            <KestrelUiLiveStatus :message="labelSpoken" />
          </template>
        </KestrelUiField>
        <KestrelUiDisabledHint :reason="labelLocked">
          <KestrelUiButton
            variant="secondary"
            size="sm"
            icon="save"
            :disabled="busy || !labelDirty || labelTooLong"
            :aria-label="t('revisions.labelSaveLabel')"
            @click="onLabel"
            >{{ t('revisions.labelSave') }}</KestrelUiButton
          >
        </KestrelUiDisabledHint>
      </section>

      <section v-if="canRestore" class="history-details__section history-details__actions">
        <p v-if="!intoCopy" class="history-details__muted">{{ t('revisions.restoreExplainer') }}</p>
        <KestrelUiAlert v-if="restoreBlocked" variant="warning"
          ><KestrelUiMessageLines :text="restoreBlocked"
        /></KestrelUiAlert>
        <KestrelUiAlert v-if="dirty" variant="warning">{{
          t(intoCopy ? 'workingCopy.loadRevisionDirty' : 'revisions.restoreDirtyWarning')
        }}</KestrelUiAlert>
        <KestrelUiButton
          variant="primary"
          icon="rotate-ccw"
          :disabled="busy || summary.skipped || isHead || !!restoreBlocked"
          @click="emit('restore')"
        >
          {{ t(intoCopy ? 'workingCopy.loadRevision' : 'revisions.restoreAction') }}
        </KestrelUiButton>
        <p v-if="isHead" class="history-details__muted">{{ t('revisions.alreadyHead') }}</p>
      </section>
    </template>
  </div>
</template>

<style lang="scss" scoped>
.history-details {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-10);
  min-width: 0;
}
.history-details__title {
  margin: 0;
  font-size: var(--k-text-lg);
  line-height: var(--k-leading-lg);
  font-weight: var(--k-weight-bold);
}
.history-details__status {
  display: flex;
  align-items: center;
}
.history-details__section {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--k-space-6);
}
.history-details__buttons {
  display: flex;
  flex-wrap: wrap;
  gap: var(--k-space-6);
}
.history-details__compare,
.history-details__label {
  align-self: stretch;
}
.history-details__actions {
  margin-top: auto;
  border-top: 1px solid var(--k-border);
  padding-top: var(--k-space-8);
}
.history-details__gap {
  margin: 0;
}
.history-details__muted {
  margin: 0;
  color: var(--k-text-secondary);
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);
}
.history-details__diff {
  margin: 0;
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);
  overflow-wrap: anywhere;
}
.history-details__blocks {
  margin: 0;
  padding-inline-start: var(--k-space-10);
  list-style: none;
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);
  overflow-wrap: anywhere;
}
</style>
