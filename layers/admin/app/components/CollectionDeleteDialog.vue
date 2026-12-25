<script setup lang="ts">
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { computed, onMounted, onUnmounted } from 'vue'
import type { StartFailure } from '../composables/useBulkStart'
import type { DeleteConflict } from '../composables/useListDelete'
import { outcomeText, outcomeTitle, type BulkVerb } from '../utils/bulk-outcome'
import type { ResultRow } from '../utils/bulk-result'
import type { BatchDeleteReport } from '../utils/collection-ops'
import { isMountOnlyReferrer, isMountReferrer } from '../utils/referrer-label'
import { namesReason } from '../utils/translation-refusals'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useT } from '#kestrel-admin/composables/useT'
import { plainText, type DisplayText } from '#kestrel-admin/utils/display-text'
import KestrelCollectionDeleteTranslationReasons from './CollectionDeleteTranslationReasons.vue'
import KestrelCollectionOfflineWarning from './CollectionOfflineWarning.vue'

export interface TranslationScope {
  locale: string
  others: string[]
  defaultLocale: string
}

const props = withDefaults(defineProps<{
  open: boolean
  report: BatchDeleteReport | null
  name?: string
  busy?: boolean
  error?: DisplayText | null
  errorTone?: 'warning' | null
  translation?: TranslationScope
  canDeleteAll?: boolean
  sessionExpired?: boolean
  collection?: string
  conflicts?: DeleteConflict[]
  failures?: readonly ResultRow[]
  done?: number
  startFailure?: StartFailure | null
  present?: readonly string[]
  workflow?: boolean
  translationLive?: boolean
}>(), { canDeleteAll: true, present: () => [], failures: () => [], done: 0, startFailure: null })
const emit = defineEmits<{ confirm: []; confirmTranslation: []; recheck: []; 'update:open': [boolean] }>()

const { t } = useT()
const { locales: siteLocales } = useContentLocales()
const capabilities = useCapabilities()
const trash = computed(() => props.collection !== undefined && capabilities.hasVerb(props.collection, 'trash'))
const verb = computed((): BulkVerb => ({ kind: trash.value ? 'trash' : 'delete' }))
const counts = computed(() => ({ done: props.done, failed: props.failures.length, total: props.done + props.failures.length }))
const outcome = computed(() => (props.failures.length ? `${outcomeText(t, verb.value, counts.value)}.` : ''))
const triable = computed(() => props.failures.filter((failure) => failure.triable).length)
const refused = computed(() => (props.conflicts?.length ?? 0) > 0 && props.collection !== undefined)
const declined = computed(() => !refused.value && !!props.error && props.errorTone === 'warning')
const blockedCount = computed(() => props.report?.blocked.length ?? 0)
const translationRefused = computed(() => canDeleteTranslationOnly.value && (props.report?.translation?.length ?? 0) > 0)
const onlyTranslation = computed(() => props.report?.translation?.some((refusal) => refusal.reason === 'lastTranslation') === true)
const translationBlocked = computed(() => translationRefused.value || (props.report?.translation === undefined && props.translationLive === true))
const entryBlocked = computed(() => blockedCount.value > 0 && blockedCount.value === props.report?.count)
const blocked = computed(() => entryBlocked.value && (!canDeleteTranslationOnly.value || translationRefused.value))
const reasonUnnamed = computed(() => translationRefused.value && !namesReason(props.report?.translation ?? []))
const nothingLeft = computed(() => translationRefused.value && !props.canDeleteAll)
const closeOnly = computed(() => refused.value || declined.value || blocked.value || nothingLeft.value)
function deleteQuestion(): string {
  const count = props.report?.count
  if (count !== undefined && count > 1) return t('list.deleteTitleMany', { n: count })
  if (props.name) return t('list.deleteTitleNamed', { name: props.name })
  return t(count === 1 ? 'list.deleteTitleOne' : 'list.deleteTitlePending')
}
const title = computed(() => {
  if (props.failures.length) return outcomeTitle(t, verb.value, counts.value)
  if ((blocked.value || nothingLeft.value) && !refused.value && !declined.value) return props.name && props.report?.count === 1 ? t('list.deleteBlockedTitleNamed', { name: props.name }) : t('list.deleteBlockedTitle')
  if (declined.value) return t('list.deleteRefusedTitle')
  if (!refused.value) return deleteQuestion()
  return t('list.deleteRefusedTitle')
})

const refusedText = computed(() => {
  const refs = props.conflicts?.flatMap((conflict) => conflict.refs) ?? []
  if (refs.every(isMountOnlyReferrer)) return t('list.deleteRefusedMounted')
  return refs.some(isMountReferrer) ? `${t('list.deleteRefused')} ${t('list.deleteRefusedMountedAlso')}` : t('list.deleteRefused')
})

const uncertain = computed(() => props.report !== null && props.report.verifiable && (!props.report.checked || props.report.undecided))
const summary = computed(() => {
  const count = props.report?.count ?? 0
  const rest = count - blockedCount.value
  if (count > 1 && uncertain.value) {
    const most = rest || count
    if (trash.value) return t(most === 1 ? 'list.trashSummaryUpToOne' : 'list.trashSummaryUpTo', { n: most })
    return t(most === 1 ? 'list.deleteSummaryUpToOne' : 'list.deleteSummaryUpTo', { n: most })
  }
  if (rest > 0 && rest < count) {
    const values = { n: rest, total: count }
    if (trash.value) return t(rest === 1 ? 'list.trashSummaryPartOne' : 'list.trashSummaryPart', values)
    return t(rest === 1 ? 'list.deleteSummaryPartOne' : 'list.deleteSummaryPart', values)
  }
  if (trash.value && count === 1 && (props.translation?.others.length === 0 || siteLocales.value.length === 1)) return t('list.trashSummaryOnly')
  if (trash.value) return count === 1 ? t('list.trashSummary') : t('list.trashSummaryPlural', { n: count })
  if (count === 1) return props.name ? t('list.deleteSummaryIrreversible') : t('list.deleteSummary')
  return t('list.deleteSummaryPlural', { n: count })
})

const canDeleteTranslationOnly = computed(() => (props.translation?.others.length ?? 0) > 0)
const localeLabel = computed(() => props.translation?.locale.toUpperCase() ?? '')
const allLocales = computed(() => (props.translation ? [props.translation.locale, ...props.translation.others] : []))
const allLocalesLabel = computed(() => allLocales.value.map((locale) => locale.toUpperCase()).join(', '))

const allBlocked = computed(() => blockedCount.value > 0)
const unverifiedKey = computed(() => {
  if (canDeleteTranslationOnly.value) return 'list.deleteRefsUnverifiedAll'
  return props.report?.count === 1 ? 'list.deleteRefsUnverified' : 'list.deleteRefsUnverifiedPlural'
})

const caution = computed(() => {
  const report = props.report
  if (!report?.verifiable) return null
  if (!report.checked) return t(unverifiedKey.value)
  if (!report.undecided || report.unknown.length > 0) return null
  return t(report.count === 1 ? 'list.deleteUndecided' : 'list.deleteUndecidedPlural')
})

const signedOut = computed(() => props.sessionExpired || props.report?.sessionExpired === true)
const disabled = computed(() => props.busy || signedOut.value)
const goingOffline = computed(() => (props.report?.offline ?? 0) > 0 || (props.report?.unknownState ?? 0) > 0)
const choicesInBody = computed(() => (props.workflow === true || goingOffline.value) && props.report !== null && canDeleteTranslationOnly.value && !closeOnly.value)

const RECHECK_INTERVAL_MS = 5000
let lastRecheck = 0

function recheckWhenBack() {
  if (!props.open || !signedOut.value || document.visibilityState !== 'visible') return
  if (Date.now() - lastRecheck < RECHECK_INTERVAL_MS) return
  lastRecheck = Date.now()
  emit('recheck')
}
onMounted(() => {
  window.addEventListener('focus', recheckWhenBack)
  document.addEventListener('visibilitychange', recheckWhenBack)
})
onUnmounted(() => {
  window.removeEventListener('focus', recheckWhenBack)
  document.removeEventListener('visibilitychange', recheckWhenBack)
})
</script>

<template>
  <KestrelUiDialog :open="open" :title="title" :locked="busy" @update:open="(v) => emit('update:open', v)">
    <KestrelBulkResult v-if="failures.length" :rows="failures" />
    <div v-else-if="refused && collection && conflicts" class="ui-dialog__stack">
      <KestrelUiAlert variant="warning" class="collection-delete__warn">
        {{ refusedText }}
      </KestrelUiAlert>
      <KestrelCollectionDeleteRefused :collection="collection" :conflicts="conflicts" />
    </div>
    <KestrelSessionExpiredNotice v-else-if="declined && signedOut" class="collection-delete__warn" :text="error ? plainText(error) : t('error.sessionExpired')" />
    <KestrelUiAlert v-else-if="declined" variant="warning" class="collection-delete__warn"><KestrelUiMessageLines :text="error" /></KestrelUiAlert>
    <div v-else class="ui-dialog__stack">
      <KestrelPresenceNote v-if="collection" :names="present" :collection="collection" />
      <template v-if="translation">
        <p v-if="translationRefused && !onlyTranslation && !reasonUnnamed">{{ t('list.translationRefusedIntro', { locale: localeLabel, n: allLocales.length }) }}</p>
        <p v-else-if="canDeleteTranslationOnly && !translationRefused">{{ t(trash ? 'list.trashTranslationIntro' : 'list.deleteTranslationIntro', { locale: localeLabel, n: allLocales.length }) }}</p>
        <p v-else-if="!canDeleteTranslationOnly && !blocked">{{ t('list.deleteLastTranslationNote') }}</p>
        <KestrelCollectionDeleteTranslationReasons v-if="translationRefused && report?.translation" :refusals="report.translation" :locale="translation.locale" />
        <KestrelUiAlert v-else-if="translationBlocked && canDeleteTranslationOnly" variant="warning">{{ t('list.deleteTranslationLive') }}</KestrelUiAlert>
        <p v-if="translationRefused && canDeleteAll && !closeOnly">{{ trash ? t('list.trashWholeNote') : t('list.deleteWholeIrreversible') }}</p>
      </template>
      <p v-if="report && !canDeleteTranslationOnly && !blocked">{{ summary }}</p>
      <KestrelCollectionOfflineWarning v-if="!choicesInBody && !closeOnly && canDeleteAll && !(canDeleteTranslationOnly && allBlocked)" :count="report?.offline ?? 0" :unknown="report?.unknownState ?? 0" :single="report?.count === 1" :languages="report?.offlineLocales" />
      <p v-if="workflow && report && !blocked && !canDeleteTranslationOnly">{{ t('list.deleteWorkflowNote') }}</p>
      <KestrelCollectionDeleteReasons v-if="report" :report="report" :collection="collection" :translation-only="canDeleteTranslationOnly" />

      <ul v-if="choicesInBody" class="collection-delete__choices" role="list">
        <li class="collection-delete__choice">
          <KestrelUiButton variant="danger-primary" :disabled="disabled || translationBlocked" @click="emit('confirmTranslation')">{{ t('list.deleteTranslationOnly', { locale: localeLabel }) }}</KestrelUiButton>
          <p v-if="workflow">{{ t('list.deleteWorkflowTranslation') }}</p>
          <KestrelUiAlert v-if="report?.shownLive && !translationBlocked" variant="warning">{{ t('list.offlineTranslation', { locale: localeLabel }) }}</KestrelUiAlert>
        </li>
        <li v-if="canDeleteAll" class="collection-delete__choice">
          <KestrelUiButton variant="danger-ghost" :disabled="disabled || allBlocked" @click="emit('confirm')">{{ t('list.deleteAllLocales', { locales: allLocalesLabel }) }}</KestrelUiButton>
          <p v-if="workflow">{{ t('list.deleteWorkflowAll') }}</p>
          <KestrelCollectionOfflineWarning v-if="!allBlocked" :count="report?.offline ?? 0" :unknown="report?.unknownState ?? 0" :single="report?.count === 1" :languages="report?.offlineLocales" />
        </li>
      </ul>

      <KestrelSessionExpiredNotice v-if="signedOut" class="collection-delete__caution" :text="t('error.sessionExpired')" />
      <template v-else>
        <KestrelUiAlert v-if="caution" variant="warning" class="collection-delete__caution">
          {{ caution }}
        </KestrelUiAlert>
        <KestrelUiAlert v-if="error" variant="error" class="collection-delete__warn"><KestrelUiMessageLines :text="error" /></KestrelUiAlert>
        <KestrelBulkStartFailure v-if="startFailure" :failure="startFailure" />
      </template>
    </div>
    <KestrelUiLiveStatus :message="outcome" />
    <template #footer>
      <KestrelUiDialogCancel :alone="failures.length ? triable === 0 : closeOnly" :disabled="busy" :label="failures.length || closeOnly ? t('list.close') : undefined" @cancel="emit('update:open', false)" />
      <KestrelUiButton v-if="triable" variant="primary" icon="rotate-cw" :loading="busy" @click="emit('confirm')">{{ t('list.publishRetryCount', { n: triable }) }}</KestrelUiButton>
      <template v-else-if="failures.length || closeOnly" />
      <template v-else-if="canDeleteTranslationOnly">
        <KestrelUiButton v-if="!choicesInBody" variant="danger-primary" :loading="busy" :disabled="disabled || translationBlocked" @click="emit('confirmTranslation')">
          {{ t('list.deleteTranslationOnly', { locale: localeLabel }) }}
        </KestrelUiButton>
        <KestrelUiButton v-if="canDeleteAll && !choicesInBody" variant="danger-ghost" :loading="busy" :disabled="disabled || allBlocked" @click="emit('confirm')">
          {{ t('list.deleteAllLocales', { locales: allLocalesLabel }) }}
        </KestrelUiButton>
      </template>
      <KestrelUiButton v-else-if="canDeleteAll" variant="danger-primary" :loading="busy" :disabled="disabled" @click="emit('confirm')">{{ t('common.delete') }}</KestrelUiButton>
    </template>
  </KestrelUiDialog>
</template>

<style lang="scss" scoped>
.collection-delete__choices {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-12);
  margin: 0;
  padding: 0;
  list-style: none;
}

.collection-delete__choice {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--k-space-4);

  p {
    margin: 0;
    color: var(--k-text-secondary);
  }
}

.collection-delete__warn {
  p { margin: 0; }
}
</style>
