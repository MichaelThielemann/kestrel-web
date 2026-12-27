<script setup lang="ts">
import { useUnsavedInput } from '#kestrel-admin/composables/useUnsavedInput'
import { computed, ref, watch } from 'vue'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useHiddenBelow } from '#kestrel-admin/composables/useHiddenBelow'
import type { StartFailure } from '#kestrel-admin/composables/useBulkStart'
import { useT } from '#kestrel-admin/composables/useT'
import { formatCount } from '../utils/count-format'
import type { SelectionAction, SelectionFacts } from '../utils/selection-facts'
import { leavesContent } from '../utils/route-update'
import { commentProblemOf } from '../utils/workflow-transitions'
import KestrelCollectionLeftOut from './CollectionLeftOut.vue'
import KestrelCollectionOfflineWarning from './CollectionOfflineWarning.vue'
import { runSummary, type BulkVerb } from '../utils/bulk-outcome'
import type { EntryFailure, ResultRow } from '../utils/bulk-result'

export interface PublishEntry {
  id: string
  name: string
  updatedAt: number | null
  to?: string
}

const props = withDefaults(
  defineProps<{
    open: boolean
    entries: readonly PublishEntry[]
    locale?: string
    busy?: boolean
    failures?: readonly EntryFailure[]
    done?: number
    step?: {
      action: string
      name?: string
      toLive: boolean
      offLive?: boolean
      verb?: string
      comment: 'none' | 'optional' | 'required'
    }
    live?: boolean
    notes?: readonly string[]
    offline?: number
    facts?: SelectionFacts | null
    leftOut?: readonly Pick<PublishEntry, 'id' | 'name' | 'to'>[]
    startFailure?: StartFailure | null
  }>(),
  {
    leftOut: () => [],
    busy: false,
    failures: () => [],
    done: 0,
    step: undefined,
    live: true,
    notes: () => [],
    offline: 0,
    facts: null,
    startFailure: null,
  },
)
const emit = defineEmits<{ confirm: [comment: string]; 'update:open': [boolean] }>()
const comment = ref('')
const attempted = ref(false)
const commentEl = ref<HTMLElement | null>(null)
const commentProblem = computed(() =>
  attempted.value && props.step?.comment === 'required' ? commentProblemOf(t, comment.value) : null,
)
watch(
  () => props.open,
  (value) => {
    if (value) {
      comment.value = ''
      attempted.value = false
    }
  },
)
function confirm(): void {
  attempted.value = true
  if (commentProblem.value !== null) {
    commentEl.value?.querySelector('textarea')?.focus()
    return
  }
  emit('confirm', comment.value)
}

const { t, lang } = useT()

const MOST_LISTED = 100
const count = computed(() => formatCount(props.entries.length, lang.value))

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

const verb = computed((): BulkVerb =>
  props.step === undefined
    ? { kind: props.live ? 'publish' : 'unpublish' }
    : { kind: 'step', label: props.step.action },
)
const first = computed(() => props.entries[0])
const title = computed(() => {
  const step = props.step
  if (props.failures.length) return runSummary(t, verb.value, props.done, props.failures).title
  if (props.entries.length === 0)
    return t(`list.nothing.${step === undefined ? (props.live ? 'publish' : 'unpublish') : (step.verb ?? 'other')}`, {
      action: action.value,
    })
  const question = step === undefined ? QUESTIONS[props.live ? 'publish' : 'unpublish'] : QUESTIONS[step.verb ?? '']
  const single = props.entries.length === 1 && first.value !== undefined
  const params = { name: first.value?.name ?? '', n: count.value, action: action.value }
  if (question !== undefined) return t(question[single ? 0 : 1], params)
  return t(single ? 'list.stepTitleOne' : 'list.stepTitle', params)
})
const action = computed(() => props.step?.action ?? t(props.live ? 'list.bulkPublish' : 'list.bulkUnpublish'))
const goesLive = computed(() => props.step?.toLive ?? props.live)
const CONFIRMS: Readonly<Record<string, string>> = {
  publish: 'list.confirmPublishEntries',
  unpublish: 'list.confirmUnpublishEntries',
  finish: 'list.confirmFinishEntries',
  reopen: 'list.confirmReopenEntries',
  submit: 'list.confirmSubmitEntries',
  approve: 'list.confirmApproveEntries',
  reject: 'list.confirmRejectEntries',
}
const confirmLabel = computed(() => {
  if (props.entries.length === 1) return action.value
  const step = props.step
  const key = step === undefined ? CONFIRMS[props.live ? 'publish' : 'unpublish'] : CONFIRMS[step.verb ?? '']
  return t(key ?? 'list.confirmStepEntries', { n: count.value, action: action.value })
})
const outcome = computed(() =>
  props.failures.length ? `${runSummary(t, verb.value, props.done, props.failures).text}.` : '',
)
const items = computed(() =>
  props.entries.slice(0, MOST_LISTED).map((entry) => ({
    key: entry.id,
    label: entry.name,
    to: entry.to,
    detail: entry.updatedAt === null ? t('list.publishChangedUnknown') : formatDateTime(entry.updatedAt),
    detailLabel: t('list.publishChangedLabel'),
  })),
)
const rows = computed(() =>
  props.failures.map((failure): ResultRow => {
    const entry = props.entries.find((candidate) => candidate.id === failure.id)
    return {
      ...failure,
      name: entry?.name ?? t('common.untitled'),
      ...(entry?.to === undefined ? {} : { to: entry.to }),
    }
  }),
)
const triable = computed(() => props.failures.filter((failure) => failure.triable).length)
const closeOnly = computed(() => props.entries.length === 0 || (props.failures.length > 0 && triable.value === 0))

const listEl = ref<HTMLElement | null>(null)
const below = useHiddenBelow(listEl, '.ui-reference-list__item', () => [props.entries, props.failures])
const lead = computed(() => {
  if (props.entries.length === 1) return t('list.publishChangedLeadOne')
  const shown = items.value.length - below.value
  return shown < props.entries.length
    ? t('list.publishChangedLeadPart', { shown: formatCount(shown, lang.value), total: count.value })
    : t('list.publishChangedLead')
})
const factsAction = computed((): SelectionAction =>
  goesLive.value ? 'publish' : (props.step?.offLive ?? !props.live) ? 'unpublish' : 'step',
)

const mayClose = useUnsavedInput(() => props.open && comment.value !== '', { guard: true, updateDrops: leavesContent })
async function close(): Promise<void> {
  if (await mayClose()) emit('update:open', false)
}
</script>

<template>
  <KestrelUiDialog
    :open="open"
    :title="title"
    :locked="busy"
    @update:open="(v) => (v ? emit('update:open', v) : close())"
  >
    <div class="ui-dialog__stack">
      <p v-if="!failures.length && goesLive && entries.length">{{ t('list.publishIntro') }}</p>
      <KestrelCollectionOfflineWarning v-if="!failures.length" :count="offline" :single="entries.length === 1" />
      <p v-if="locale">{{ t('list.publishLocale', { locale: locale.toUpperCase() }) }}</p>
      <KestrelCollectionSelectionFacts
        v-if="!failures.length"
        :facts="facts"
        :action="factsAction"
        :label="action"
        :count="entries.length"
        :notes="notes"
      />
      <KestrelCollectionLeftOut v-if="!failures.length" :entries="leftOut" :action="action" />
      <p v-if="step && entries.length === 0">{{ t('list.stepNone') }}</p>
      <KestrelBulkResult v-if="failures.length" :rows="rows" />
      <div v-else-if="entries.length">
        <p class="collection-publish__lead">{{ lead }}</p>
        <div ref="listEl" class="collection-publish__list">
          <KestrelUiReferenceList :items="items" />
        </div>
      </div>
      <div v-if="step && step.comment !== 'none' && !failures.length && entries.length" ref="commentEl">
        <KestrelUiField
          v-slot="fieldProps"
          :label="t('workflow.commentLabel')"
          :hint="step.comment === 'required' ? t('workflow.commentRequired') : t('list.stepCommentHint')"
          hint-visible
          :error="commentProblem"
          :required="step.comment === 'required'"
        >
          <KestrelUiTextarea v-bind="fieldProps" v-model="comment" :rows="3" />
        </KestrelUiField>
      </div>
      <KestrelBulkStartFailure v-if="startFailure" :failure="startFailure" />
      <KestrelUiLiveStatus :message="outcome" />
    </div>
    <template #footer>
      <KestrelUiDialogCancel
        :alone="closeOnly"
        :disabled="busy"
        :label="closeOnly || failures.length ? t('common.close') : undefined"
        @cancel="close"
      />
      <KestrelUiButton v-if="triable" variant="primary" :loading="busy" @click="confirm">{{
        triable === 1 ? t('common.retry') : t('list.retryEntries', { n: triable })
      }}</KestrelUiButton>
      <KestrelUiButton
        v-else-if="!failures.length && entries.length"
        variant="primary"
        :loading="busy"
        @click="confirm"
        >{{ confirmLabel }}</KestrelUiButton
      >
    </template>
  </KestrelUiDialog>
</template>

<style lang="scss" scoped>
@use '../assets/scss/mixins';

.collection-publish__lead {
  margin: 0 0 var(--k-space-6);
  color: var(--k-text-secondary);
}

.collection-publish__list {
  @include mixins.result-list;
}
</style>
