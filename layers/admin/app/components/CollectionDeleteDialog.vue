<script setup lang="ts">
import { computed, onMounted, onUnmounted } from 'vue'
import type { DeleteConflict } from '../composables/useListBatchActions'
import type { BatchDeleteReport } from '../utils/collection-ops'
import { isMountReferrer } from '../utils/referrer-label'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useT } from '#kestrel-admin/composables/useT'
import { plainText, type DisplayText } from '#kestrel-admin/utils/display-text'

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
  outcome?: { done: number; total: number } | null
  present?: readonly string[]
  workflow?: boolean
  translationLive?: boolean
}>(), { canDeleteAll: true, present: () => [] })
const emit = defineEmits<{ confirm: []; confirmTranslation: []; recheck: []; 'update:open': [boolean] }>()

const { t } = useT()
const capabilities = useCapabilities()
const trash = computed(() => props.collection !== undefined && capabilities.hasVerb(props.collection, 'trash'))
const REF_PREVIEW = 5
const refused = computed(() => (props.conflicts?.length ?? 0) > 0 && props.collection !== undefined)
const declined = computed(() => !refused.value && !!props.error && props.errorTone === 'warning')
const allReferenced = computed(() => !!props.report && props.report.count > 0 && props.report.referencedCount === props.report.count && (props.report.checked || mountedCount.value > 0))
const blocked = computed(() => allReferenced.value && !canDeleteTranslationOnly.value)
const closeOnly = computed(() => refused.value || declined.value || blocked.value)
const title = computed(() => {
  if (blocked.value && !refused.value && !declined.value) return t('list.deleteBlockedTitle')
  if (declined.value) return t('list.deleteRefusedTitle')
  if (!refused.value) return props.name && props.report?.count === 1 ? t('list.deleteTitleNamed', { name: props.name }) : t('common.delete')
  return props.outcome && props.outcome.done > 0 ? t(trash.value ? 'list.trashSomeTitle' : 'list.deleteSomeTitle', props.outcome) : t('list.deleteRefusedTitle')
})

const mountRefs = computed(() => (props.report?.references ?? []).filter(isMountReferrer))
const plainRefs = computed(() => (props.report?.references ?? []).filter((r) => !isMountReferrer(r)))
const mountedCount = computed(() => props.report?.mountedCount ?? 0)
const plainCount = computed(() => props.report?.plainCount ?? 0)
const plainWarn = computed(() => {
  const count = props.report?.count ?? 0
  if (canDeleteTranslationOnly.value) return t('list.deleteAllBlocked')
  if (count === 1) return t('list.deleteBlockedOne')
  if (plainCount.value === count) return t('list.deleteBlockedAll', { n: count })
  return plainCount.value === 1 ? t('list.deleteReferrersWarnOne') : t('list.deleteReferrersWarn', { n: plainCount.value })
})
const mountOnlyRefusals = computed(() => (props.conflicts ?? []).filter((conflict) => conflict.refs.every(isMountReferrer)).length)
const someMountRefusal = computed(() => (props.conflicts ?? []).some((conflict) => conflict.refs.some(isMountReferrer)))
const mountedWarn = computed(() => {
  if (canDeleteTranslationOnly.value) return t('list.deleteAllMountedWarn')
  if (mountedCount.value === 1) return props.report?.count === 1 ? t('list.deleteMountedWarn') : t('list.deleteMountedWarnOne')
  return t('list.deleteMountedWarnPlural', { n: mountedCount.value })
})
const refusedText = computed(() => {
  const n = props.conflicts?.length ?? 0
  if (mountOnlyRefusals.value === n) return n === 1 ? t('list.deleteRefusedMounted') : t('list.deleteRefusedMountedPlural', { n })
  const generic = n === 1 ? t('list.deleteRefused') : t('list.deleteRefusedPlural', { n })
  return someMountRefusal.value ? `${generic} ${t('list.deleteRefusedMountedSome')}` : generic
})

const summary = computed(() => {
  const count = props.report?.count ?? 0
  const rest = count - (props.report?.referencedCount ?? 0)
  if (count > 1 && props.report?.verifiable && !props.report.checked) {
    const most = rest || count
    if (trash.value) return t(most === 1 ? 'list.trashSummaryUpToOne' : 'list.trashSummaryUpTo', { n: most })
    return t(most === 1 ? 'list.deleteSummaryUpToOne' : 'list.deleteSummaryUpTo', { n: most })
  }
  if (rest > 0 && rest < count) {
    const values = { n: rest, total: count }
    if (trash.value) return t(rest === 1 ? 'list.trashSummaryPartOne' : 'list.trashSummaryPart', values)
    return t(rest === 1 ? 'list.deleteSummaryPartOne' : 'list.deleteSummaryPart', values)
  }
  if (trash.value) return count === 1 ? t('list.trashSummary') : t('list.trashSummaryPlural', { n: count })
  if (count === 1) return props.name ? t('list.deleteSummaryIrreversible') : t('list.deleteSummary')
  return t('list.deleteSummaryPlural', { n: count })
})

const canDeleteTranslationOnly = computed(() => (props.translation?.others.length ?? 0) > 0)
const localeLabel = computed(() => props.translation?.locale.toUpperCase() ?? '')
const allLocales = computed(() => (props.translation ? [props.translation.locale, ...props.translation.others] : []))
const allLocalesLabel = computed(() => allLocales.value.map((locale) => locale.toUpperCase()).join(', '))

const allBlocked = computed(() => (props.report?.referencedCount ?? 0) > 0)
const unverifiedKey = computed(() => {
  if (canDeleteTranslationOnly.value) return 'list.deleteRefsUnverifiedAll'
  return props.report?.count === 1 ? 'list.deleteRefsUnverified' : 'list.deleteRefsUnverifiedPlural'
})

const signedOut = computed(() => props.sessionExpired || props.report?.sessionExpired === true)
const disabled = computed(() => props.busy || signedOut.value)
const choicesInBody = computed(() => props.workflow === true && props.report !== null && canDeleteTranslationOnly.value && !closeOnly.value)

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
    <div v-if="refused && collection && conflicts" class="ui-dialog__stack">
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
        <p v-if="canDeleteTranslationOnly">{{ t(trash ? 'list.trashTranslationIntro' : 'list.deleteTranslationIntro', { locale: localeLabel, n: allLocales.length }) }}</p>
        <KestrelUiAlert v-else variant="warning">{{ t('list.deleteLastTranslationNote') }}</KestrelUiAlert>
        <KestrelUiAlert v-if="translationLive && canDeleteTranslationOnly" variant="warning">{{ t('list.deleteTranslationLive') }}</KestrelUiAlert>
      </template>
      <p v-if="report && !canDeleteTranslationOnly && !blocked">{{ summary }}</p>
      <p v-if="workflow && report && !blocked && !canDeleteTranslationOnly">{{ t('list.deleteWorkflowNote') }}</p>
      <KestrelUiAlert v-if="report && report.referencedCount > 0" variant="warning" class="collection-delete__warn">
        <template v-if="plainCount > 0">
          <p>{{ plainWarn }}</p>
          <KestrelReferrerList class="collection-delete__refs" :refs="plainRefs" :limit="REF_PREVIEW" :label="t('media.remove.usedOn')" />
        </template>
        <template v-if="mountedCount > 0">
          <p :class="{ 'collection-delete__refs': plainCount > 0 }">{{ mountedWarn }}</p>
          <KestrelReferrerList :refs="mountRefs" />
        </template>
      </KestrelUiAlert>

      <ul v-if="choicesInBody" class="collection-delete__choices" role="list">
        <li class="collection-delete__choice">
          <KestrelUiButton variant="danger-primary" :disabled="disabled || translationLive" @click="emit('confirmTranslation')">{{ t('list.deleteTranslationOnly', { locale: localeLabel }) }}</KestrelUiButton>
          <p>{{ t('list.deleteWorkflowTranslation') }}</p>
        </li>
        <li v-if="canDeleteAll" class="collection-delete__choice">
          <KestrelUiButton variant="danger-ghost" :disabled="disabled || allBlocked" @click="emit('confirm')">{{ t('list.deleteAllLocales', { locales: allLocalesLabel }) }}</KestrelUiButton>
          <p>{{ t('list.deleteWorkflowAll') }}</p>
        </li>
      </ul>

      <KestrelSessionExpiredNotice v-if="signedOut" class="collection-delete__caution" :text="t('error.sessionExpired')" />
      <template v-else>
        <KestrelUiAlert v-if="report && report.verifiable && report.checked === false" variant="warning" class="collection-delete__caution">
          {{ t(unverifiedKey) }}
        </KestrelUiAlert>
        <KestrelUiAlert v-if="error" variant="error" class="collection-delete__warn"><KestrelUiMessageLines :text="error" /></KestrelUiAlert>
      </template>
    </div>
    <template #footer>
      <KestrelUiButton :variant="closeOnly ? 'secondary' : 'ghost'" :disabled="busy" @click="emit('update:open', false)">{{ closeOnly ? t('list.close') : t('common.cancel') }}</KestrelUiButton>
      <template v-if="closeOnly" />
      <template v-else-if="canDeleteTranslationOnly">
        <KestrelUiButton v-if="!choicesInBody" variant="danger-primary" :loading="busy" :disabled="disabled || translationLive" @click="emit('confirmTranslation')">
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
  p + p { margin-block-start: var(--k-space-6); }
  .collection-delete__refs { margin-block: var(--k-space-6) var(--k-space-4); }
  p + .ui-reference-list { margin-block-start: var(--k-space-6); }
}
</style>
