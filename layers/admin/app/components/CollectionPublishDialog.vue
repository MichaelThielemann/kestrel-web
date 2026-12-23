<script setup lang="ts">
import { useUnsavedInput } from '#kestrel-admin/composables/useUnsavedInput'
import { computed, ref, watch } from 'vue'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useHiddenBelow } from '#kestrel-admin/composables/useHiddenBelow'
import type { PublishFailure } from '#kestrel-admin/composables/useListBatchActions'
import { useT } from '#kestrel-admin/composables/useT'
import { noticeIcon } from '../utils/notice-icon'
import KestrelCollectionOfflineWarning from './CollectionOfflineWarning.vue'

export interface PublishEntry {
  id: string
  name: string
  updatedAt: number | null
  to?: string
}

const props = withDefaults(defineProps<{
  open: boolean
  entries: readonly PublishEntry[]
  locale?: string
  busy?: boolean
  failures?: readonly PublishFailure[]
  done?: number
  step?: { action: string, toLive: boolean, offLive?: boolean, verb?: string, comment: 'none' | 'optional' | 'required' }
  live?: boolean
  notes?: readonly string[]
  offline?: number
}>(), { busy: false, failures: () => [], done: 0, step: undefined, live: true, notes: () => [], offline: 0 })
const emit = defineEmits<{ confirm: [comment: string]; 'update:open': [boolean] }>()
const comment = ref('')
const attempted = ref(false)
const commentProblem = computed(() => (attempted.value && props.step?.comment === 'required' && comment.value.trim() === '' ? t('workflow.commentMissing') : null))
watch(() => props.open, (value) => { if (value) { comment.value = ''; attempted.value = false } })
function confirm(): void {
  attempted.value = true
  if (props.step?.comment === 'required' && comment.value.trim() === '') return
  emit('confirm', comment.value.trim())
}

const { t } = useT()

const QUESTIONS: Readonly<Record<string, readonly [string, string]>> = {
  publish: ['list.publishTitle', 'list.publishTitlePlural'],
  unpublish: ['list.unpublishTitle', 'list.unpublishTitlePlural'],
  finish: ['list.finishTitle', 'list.finishTitlePlural'],
  reopen: ['list.reopenTitle', 'list.reopenTitlePlural'],
  submit: ['list.submitTitle', 'list.submitTitlePlural'],
  approve: ['list.approveTitle', 'list.approveTitlePlural'],
  reject: ['list.rejectTitle', 'list.rejectTitlePlural'],
}
const { formatDateTime } = useAdminFormat()

const shown = computed(() => (props.failures.length ? props.entries.filter((entry) => props.failures.some((failure) => failure.id === entry.id)) : props.entries))
const first = computed(() => shown.value[0])
const title = computed(() => {
  const step = props.step
  if (props.failures.length) {
    if (step !== undefined) return t('list.stepResultTitle', { action: step.action, n: props.failures.length, total: props.entries.length })
    return t(props.live ? 'list.publishResultTitle' : 'list.unpublishResultTitle', { n: props.failures.length, total: props.entries.length })
  }
  if (shown.value.length === 0) return t(`list.nothing.${step === undefined ? (props.live ? 'publish' : 'unpublish') : (step.verb ?? 'other')}`, { action: action.value })
  const question = step === undefined ? QUESTIONS[props.live ? 'publish' : 'unpublish'] : QUESTIONS[step.verb ?? '']
  const single = shown.value.length === 1 && first.value !== undefined
  const params = { name: first.value?.name ?? '', n: shown.value.length, action: action.value }
  if (question !== undefined) return t(question[single ? 0 : 1], params)
  return t(single ? 'list.stepTitleOne' : 'list.stepTitle', params)
})
const action = computed(() => props.step?.action ?? t(props.live ? 'list.bulkPublish' : 'list.bulkUnpublish'))
const goesLive = computed(() => props.step?.toLive ?? props.live)
const icon = computed(() => {
  if (props.step === undefined) return props.live ? 'upload' as const : 'undo' as const
  return props.step.toLive ? 'upload' as const : props.step.offLive ? 'undo' as const : undefined
})
const confirmLabel = computed(() => (props.step !== undefined && shown.value.length === 1 && !props.notes.length ? action.value : t('list.confirmCount', { action: action.value, n: shown.value.length })))
const failedSummary = computed(() => {
  const params = { done: props.done, n: props.failures.length }
  if (props.step !== undefined) return t('list.stepFailedSummary', params)
  return t(props.live ? 'list.publishFailedSummary' : 'list.unpublishFailedSummary', params)
})
const items = computed(() => shown.value.map((entry) => ({
  key: entry.id,
  label: entry.name,
  to: entry.to,
  detail: entry.updatedAt === null ? t('list.publishChangedUnknown') : formatDateTime(entry.updatedAt),
  detailLabel: t('list.publishChangedLabel'),
})))
const allRefused = computed(() => props.failures.length > 0 && props.failures.every((failure) => failure.refused))
const tone = computed(() => (allRefused.value ? 'warning' : 'error'))
const rows = computed(() => items.value.map((item) => {
  const failure = props.failures.find((f) => f.id === item.key)
  return { item, reason: failure?.reason, refused: failure?.refused === true, tone: failure?.refused ? 'warning' as const : 'error' as const }
}))
const retryRows = computed(() => rows.value.filter((row) => !row.refused))
const refusedRows = computed(() => rows.value.filter((row) => row.refused))

const listEl = ref<HTMLElement | null>(null)
const below = useHiddenBelow(listEl, '.ui-reference-list__item', () => [shown.value, props.failures])

const mayClose = useUnsavedInput(() => props.open && comment.value.trim() !== '')
function close(): void {
  if (mayClose()) emit('update:open', false)
}
</script>

<template>
  <KestrelUiDialog :open="open" :title="title" :locked="busy" @update:open="(v) => (v ? emit('update:open', v) : close())">
    <div class="ui-dialog__stack">
      <p v-if="!failures.length && goesLive && entries.length">{{ t('list.publishIntro') }}</p>
      <KestrelCollectionOfflineWarning v-if="!failures.length" :count="offline" :single="entries.length === 1" />
      <p v-if="locale">{{ t('list.publishLocale', { locale: locale.toUpperCase() }) }}</p>
      <KestrelUiAlert v-if="notes.length && !failures.length" variant="info">
        <p v-for="note in notes" :key="note" class="collection-publish__note">{{ note }}</p>
      </KestrelUiAlert>
      <p v-if="step && entries.length === 0">{{ t('list.stepNone') }}</p>
      <div v-if="entries.length">
        <p v-if="!failures.length" class="collection-publish__lead">{{ t('list.publishChangedLead') }}</p>
        <div ref="listEl" class="collection-publish__list">
          <template v-if="failures.length">
            <KestrelUiRowList v-if="retryRows.length">
              <li v-for="row in retryRows" :key="row.item.key" class="collection-publish__row">
                <KestrelUiReferenceList :items="[row.item]" />
                <p v-if="row.reason" class="collection-publish__reason" :data-tone="row.tone">
                  <KestrelUiIcon :name="noticeIcon[row.tone]" :size="14" class="collection-publish__icon" /><KestrelUiMessageLines :text="row.reason" />
                </p>
              </li>
            </KestrelUiRowList>
            <template v-if="refusedRows.length">
              <h3 class="collection-publish__heading" :class="{ 'collection-publish__heading--after': retryRows.length }">{{ t('list.publishRefusedHeading') }}</h3>
              <KestrelUiRowList>
                <li v-for="row in refusedRows" :key="row.item.key" class="collection-publish__row">
                  <KestrelUiReferenceList :items="[row.item]" />
                  <p v-if="row.reason" class="collection-publish__reason" :data-tone="row.tone">
                    <KestrelUiIcon :name="noticeIcon[row.tone]" :size="14" class="collection-publish__icon" /><KestrelUiMessageLines :text="row.reason" />
                  </p>
                </li>
              </KestrelUiRowList>
            </template>
          </template>
          <KestrelUiReferenceList v-else :items="items" />
        </div>
        <p v-if="below > 0" class="collection-publish__more">{{ t('list.publishMore', { n: below }) }}</p>
      </div>
      <KestrelUiField v-if="step && step.comment !== 'none' && !failures.length && entries.length" v-slot="fieldProps" :label="t('workflow.commentLabel')" :hint="step.comment === 'required' ? t('workflow.commentRequired') : t('list.stepCommentHint')" hint-visible :error="commentProblem" :required="step.comment === 'required'">
        <KestrelUiTextarea v-bind="fieldProps" v-model="comment" :rows="3" />
      </KestrelUiField>
      <KestrelUiAlert v-if="failures.length" :variant="tone">{{ failedSummary }}</KestrelUiAlert>
    </div>
    <template #footer>
      <KestrelUiButton variant="ghost" :disabled="busy" @click="close">{{ t(allRefused || entries.length === 0 ? 'common.close' : 'common.cancel') }}</KestrelUiButton>
      <KestrelUiButton v-if="failures.length && !allRefused" variant="primary" icon="rotate-cw" :loading="busy" @click="confirm">{{ t('list.publishRetryCount', { n: retryRows.length }) }}</KestrelUiButton>
      <KestrelUiButton v-else-if="!failures.length && entries.length" variant="primary" :icon="icon" :loading="busy" @click="confirm">{{ confirmLabel }}</KestrelUiButton>
    </template>
  </KestrelUiDialog>
</template>

<style lang="scss" scoped>
.collection-publish__note {
  margin: 0;

  & + & { margin-block-start: var(--k-space-4); }
}

.collection-publish__lead {
  margin: 0 0 var(--k-space-6);
  color: var(--k-text-secondary);
}

.collection-publish__list {
  position: relative;
  max-block-size: min(40vh, 20rem);
  overflow-y: auto;
  overscroll-behavior: contain;
}

.collection-publish__row {
  padding-block: var(--k-space-6);
}

.collection-publish__heading {
  margin: 0 0 var(--k-space-6);
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
  font-weight: var(--k-weight-medium);
  color: var(--k-text-secondary);

  &--after { margin-block-start: var(--k-space-12); }
}

.collection-publish__reason {
  display: flex;
  gap: var(--k-space-4);
  margin: var(--k-space-4) 0 0;
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
}

.collection-publish__icon {
  flex: none;
  margin-block-start: var(--k-space-2);
}

.collection-publish__reason[data-tone='warning'] .collection-publish__icon {
  color: var(--k-warning-icon);
}

.collection-publish__reason[data-tone='error'] .collection-publish__icon {
  color: var(--k-danger);
}

.collection-publish__more {
  margin: var(--k-space-6) 0 0;
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
}
</style>
