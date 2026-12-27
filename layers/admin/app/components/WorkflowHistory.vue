<script setup lang="ts">
import type { AdminCollection } from '#kestrel-admin/types/kestrel'
import type { DisplayText } from '../utils/display-text'
import { SCHEDULE_AUTHOR } from '../utils/revision-author'
import { stateLabel, transitionLabel, type HistoryItem } from '../utils/workflow-transitions'
import { useWorkflowHistory } from '../composables/useWorkflowStatus'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  collection: AdminCollection
  id: string
  locale: string
  open: boolean
}>()

const { t, lang } = useT()
const { formatMoment } = useAdminFormat()
const history = useWorkflowHistory(
  computed(() => props.collection),
  props.id,
  () => props.locale,
)

watch(
  () => [props.open, props.locale] as const,
  ([open]) => {
    if (open) void history.reload()
  },
  { immediate: true },
)

const failure = computed<DisplayText>(() => {
  const id = history.errorId.value
  const message = t('workflow.historyFailed')
  return id === undefined ? message : { message, technical: [{ text: t('error.idSegment', { id }), errorId: id }] }
})

const state = (value: string) => stateLabel(props.collection, value, t, lang.value)

function byline(item: HistoryItem): string {
  const when = formatMoment(item.at)
  if (item.actor.id === null && item.actor.name === SCHEDULE_AUTHOR) {
    return item.scheduledBy?.name
      ? t('workflow.historyBySchedule', { name: item.scheduledBy.name, when })
      : t('workflow.historyByScheduleAnonymous', { when })
  }
  return t('workflow.historyBy', { name: item.actor.name ?? t('revisions.deletedAuthor'), when })
}
</script>

<template>
  <div class="workflow-history">
    <p
      v-if="history.loading.value && history.items.value.length === 0 && !history.failed.value"
      class="workflow-history__muted"
      role="status"
    >
      {{ t('workflow.historyLoading') }}
    </p>
    <KestrelUiAlert v-if="history.failed.value" variant="error">
      <KestrelUiMessageLines :text="failure" />
      <template #actions
        ><KestrelUiButton
          type="button"
          variant="secondary"
          size="sm"
          icon="rotate-cw"
          :loading="history.loading.value"
          @click="history.reload"
          >{{ t('workflow.historyRetry') }}</KestrelUiButton
        ></template
      >
    </KestrelUiAlert>
    <KestrelUiEmptyState
      v-else-if="history.items.value.length === 0 && !history.loading.value"
      icon="history"
      :title="t('workflow.historyEmpty')"
      :description="t('workflow.historyEmptyHint')"
    />
    <template v-if="history.items.value.length > 0">
      <KestrelUiRowList ordered class="workflow-history__list" :aria-label="t('workflow.historyLabel')">
        <li v-for="item in history.items.value" :key="item.id" class="workflow-history__item">
          <p class="workflow-history__step">
            <strong>{{ transitionLabel(collection, item.transition, t, lang) }}</strong>
            <span class="workflow-history__states">{{
              t('workflow.historyStep', { from: state(item.from), to: state(item.to) })
            }}</span>
          </p>
          <p class="workflow-history__by">{{ byline(item) }}</p>
          <p v-if="item.comment" class="workflow-history__comment">{{ item.comment }}</p>
        </li>
      </KestrelUiRowList>
      <KestrelUiButton
        v-if="history.hasMore.value"
        type="button"
        variant="secondary"
        size="sm"
        :loading="history.loading.value"
        @click="history.loadMore"
        >{{ t('workflow.historyMore') }}</KestrelUiButton
      >
    </template>
  </div>
</template>

<style lang="scss" scoped>
.workflow-history {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--k-space-12);
  min-width: 0;
  overflow-y: auto;
}
.workflow-history > :where(.ui-alert, .ui-empty) {
  align-self: stretch;
}
.workflow-history__list {
  align-self: stretch;
  display: flex;
  flex-direction: column;
}
.workflow-history__item {
  padding-block: var(--k-space-6);
}
.workflow-history__step,
.workflow-history__by,
.workflow-history__comment {
  margin: 0;
}
.workflow-history__step {
  display: flex;
  flex-wrap: wrap;
  gap: var(--k-space-4) var(--k-space-8);
  color: var(--k-text);
}
.workflow-history__states,
.workflow-history__by,
.workflow-history__muted {
  color: var(--k-text-secondary);
}
.workflow-history__muted {
  margin: 0;
}
.workflow-history__comment {
  margin-block-start: var(--k-space-4);
  color: var(--k-text);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
