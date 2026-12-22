<script setup lang="ts">
import type { RevisionDetail, RevisionSummary } from '#kestrel-admin/types/api'
import type { DisplayText } from '../utils/display-text'
import { humanizeFieldName } from '../utils/humanize'
import { resolveLocalized } from '../utils/localized'
import type { BlockChangeKind } from '../utils/revision-block-diff'
import { diffRevision } from '../utils/revision-diff'
import { revisionAuthorName } from '../utils/revision-author'
import { fieldNames } from '../utils/revision-restore'
import { statusLabel, type StatusChoice } from '../utils/workflow-status'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useBlocks } from '#kestrel-admin/composables/useBlocks'
import { useT } from '#kestrel-admin/composables/useT'

const BLOCK_CHANGE_KEYS: Record<BlockChangeKind, string> = {
  added: 'revisions.diffBlockAdded',
  removed: 'revisions.diffBlockRemoved',
  moved: 'revisions.diffBlockMoved',
  changed: 'revisions.diffBlockChanged',
  hidden: 'revisions.diffBlockHidden',
  shown: 'revisions.diffBlockShown',
}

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
}>()
const emit = defineEmits<{ restore: []; label: [string | null] }>()

const { t, lang } = useT()
const { formatSize } = useAdminFormat()

const { formatDateTime } = useAdminFormat()

const labelDraft = ref('')
watch(() => props.summary?.id, () => { labelDraft.value = props.summary?.label ?? '' }, { immediate: true })

const labelDirty = computed(() => labelDraft.value.trim() !== (props.summary?.label ?? ''))

const { blocks: blockDefinitions } = useBlocks()
const blockDefinitionByType = computed(() => Object.fromEntries(blockDefinitions.value.map((def) => [def.name, def])))

const diff = computed(() => {
  if (!props.detail) return null
  const fieldsByType = Object.fromEntries(blockDefinitions.value.map((def) => [def.name, def.fields]))
  return diffRevision(props.detail.snapshot, props.values, props.fieldKeys, props.blocksField, fieldsByType, props.emptyValues)
})

const changedFields = computed(() => fieldNames(diff.value?.fields, props.fieldLabels))

const blockEntries = computed(() => (diff.value?.blockList ?? []).map((change) => {
  const def = blockDefinitionByType.value[change.type]
  const fields = change.props.map((name) => resolveLocalized(def?.fields[name]?.label, lang.value) ?? humanizeFieldName(name))
  const changes = change.kinds.map((kind) => t(BLOCK_CHANGE_KEYS[kind], { fields: fields.join(', ') })).join(', ')
  return {
    key: `${change.kinds[0]}:${change.id}`,
    text: t('revisions.diffBlockLine', { block: resolveLocalized(def?.label, lang.value) ?? change.type, position: change.position, changes }),
  }
}))

function onLabel(): void {
  const next = labelDraft.value.trim()
  emit('label', next === '' ? null : next)
}
</script>

<template>
  <div class="history-details">
    <KestrelUiEmptyState v-if="!summary" :title="t('revisions.selectHint')" />
    <template v-else>
      <h3 class="history-details__title">{{ formatDateTime(summary.createdAt) }}</h3>
      <dl class="history-details__facts">
        <dt>{{ t('revisions.author') }}</dt>
        <dd>{{ revisionAuthorName(t, summary.author) }}</dd>
        <dt>{{ t('revisions.kind') }}</dt>
        <dd>{{ summary.kind === 'restore' ? t('revisions.kindRestore') : t('revisions.kindSave') }}</dd>
        <dt>{{ t('revisions.branch') }}</dt>
        <dd>{{ t('revisions.branchN', { n: branch }) }}<template v-if="isHead"> · {{ t('revisions.headMarker') }}</template></dd>
        <dt>{{ t('revisions.status') }}</dt>
        <dd>
          {{ summary.status ? statusLabel(statusChoices, summary.status, lang) : '—' }}
          <span v-if="summary.live" class="history-details__live">{{ t('revisions.liveMarker') }}</span>
        </dd>
        <dt>{{ t('revisions.size') }}</dt>
        <dd>{{ formatSize(summary.bytes) }}</dd>
        <dt>{{ t('revisions.locale') }}</dt>
        <dd>{{ summary.locale.toUpperCase() }}</dd>
      </dl>

      <KestrelUiAlert v-if="summary.skipped" variant="warning">{{ t('revisions.skippedNotice') }}</KestrelUiAlert>
      <KestrelUiAlert v-if="droppedFields.length || missingFields.length" variant="warning">
        <template #title>{{ t('revisions.gapTitle') }}</template>
        <p v-if="droppedFields.length" class="history-details__gap">{{ t('revisions.droppedFields', { fields: droppedFields.join(', ') }) }}</p>
        <p v-if="missingFields.length" class="history-details__gap">{{ t('revisions.missingFields', { fields: missingFields.join(', ') }) }}</p>
      </KestrelUiAlert>

      <section class="history-details__section">
        <KestrelSectionLabel :label="t('revisions.diffHeading')" />
        <p v-if="loading" class="history-details__muted">{{ t('revisions.loadingDetail') }}</p>
        <p v-else-if="!diff" class="history-details__muted">{{ t('revisions.noSnapshot') }}</p>
        <p v-else-if="diff.equal" class="history-details__muted">{{ t('revisions.diffEqual') }}</p>
        <template v-else>
          <p v-if="changedFields.length" class="history-details__diff">{{ t('revisions.diffFields', { fields: changedFields.join(', ') }) }}</p>
          <p v-if="diff.blocksBefore !== diff.blocksAfter" class="history-details__diff">
            {{ t('revisions.diffBlockCount', { before: diff.blocksBefore, after: diff.blocksAfter }) }}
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
      </section>

      <section v-if="canLabel" class="history-details__section">
        <KestrelUiField :label="t('revisions.labelField')" :hint="t('revisions.labelHint')">
          <template #default="f">
            <KestrelUiTextInput v-model="labelDraft" :disabled="busy" maxlength="200" v-bind="f" />
          </template>
        </KestrelUiField>
        <KestrelUiButton variant="secondary" size="sm" icon="check" :disabled="busy || !labelDirty" @click="onLabel">{{ t('revisions.labelSave') }}</KestrelUiButton>
      </section>

      <section v-if="canRestore" class="history-details__section history-details__actions">
        <p class="history-details__muted">{{ t(intoCopy ? 'workingCopy.loadRevisionExplainer' : 'revisions.restoreExplainer') }}</p>
        <KestrelUiAlert v-if="restoreBlocked" variant="warning"><KestrelUiMessageLines :text="restoreBlocked" /></KestrelUiAlert>
        <KestrelUiAlert v-if="dirty" variant="warning">{{ t(intoCopy ? 'workingCopy.loadRevisionDirty' : 'revisions.restoreDirtyWarning') }}</KestrelUiAlert>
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
.history-details__facts {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: var(--k-space-4) var(--k-space-8);
  margin: 0;
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);

  dt { color: var(--k-text-secondary); }
  dd { margin: 0; min-width: 0; overflow-wrap: anywhere; }
}
.history-details__live {
  margin-inline-start: var(--k-space-4);
  border: 1px solid var(--k-success);
  border-radius: var(--k-radius-sm);
  padding: 0 var(--k-space-4);
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
  color: var(--k-success-text);
}
.history-details__section {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--k-space-6);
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
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);
  overflow-wrap: anywhere;
}
</style>
