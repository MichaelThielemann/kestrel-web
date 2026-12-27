<script setup lang="ts">
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { computed, nextTick, onMounted, onUnmounted, ref, useId, watch } from 'vue'
import type { StartFailure } from '../composables/useBulkStart'
import type { DeleteConflict } from '../composables/useListDelete'
import { runSummary, type BulkVerb } from '../utils/bulk-outcome'
import type { ResultRow } from '../utils/bulk-result'
import type { BatchDeleteReport } from '../utils/collection-ops'
import { formatCount } from '../utils/count-format'
import type { SelectionFacts } from '../utils/selection-facts'
import { isMountOnlyReferrer, isMountReferrer } from '../utils/referrer-label'
import { namesReason } from '../utils/translation-refusals'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { pauseText } from '../utils/server-pause'
import { useTrashUntil } from '#kestrel-admin/composables/useTrashUntil'
import { useT } from '#kestrel-admin/composables/useT'
import type { DisplayText } from '#kestrel-admin/utils/display-text'
import { pluralRule } from '#kestrel-admin/utils/validation-text'
import KestrelCollectionCopyLoss from './CollectionCopyLoss.vue'
import KestrelCollectionDeleteTranslationReasons from './CollectionDeleteTranslationReasons.vue'
import KestrelCollectionLeftOut from './CollectionLeftOut.vue'
import KestrelCollectionOfflineWarning from './CollectionOfflineWarning.vue'

export interface TranslationScope {
  locale: string
  others: string[]
  /** The further languages that were only begun, which `others` leaves out. */
  begun?: string[]
  defaultLocale: string
}

const props = withDefaults(
  defineProps<{
    open: boolean
    report: BatchDeleteReport | null
    name?: string
    nameOf?: (id: string) => string | undefined
    facts?: SelectionFacts | null
    leftOut?: readonly { id: string; name: string; to?: string }[]
    busy?: boolean
    error?: DisplayText | null
    changed?: DisplayText | null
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
  }>(),
  {
    canDeleteAll: true,
    present: () => [],
    failures: () => [],
    done: 0,
    startFailure: null,
    nameOf: undefined,
    facts: null,
    leftOut: () => [],
  },
)
const emit = defineEmits<{
  confirm: []
  confirmTranslation: []
  recheck: []
  retryPause: []
  'update:open': [boolean]
}>()

const { t, lang } = useT()
const { locales: siteLocales } = useContentLocales()
const capabilities = useCapabilities()
const trash = computed(() => props.collection !== undefined && capabilities.hasVerb(props.collection, 'trash'))
const until = useTrashUntil('entries', () => severalGo.value)
const verb = computed((): BulkVerb => ({ kind: trash.value ? 'trash' : 'delete' }))
const run = computed(() => runSummary(t, verb.value, props.done, props.failures))
const outcome = computed(() => (props.failures.length ? `${run.value.text}.` : ''))
const triable = computed(() => props.failures.filter((failure) => failure.triable).length)
const refused = computed(() => (props.conflicts?.length ?? 0) > 0 && props.collection !== undefined)
const declined = computed(() => !refused.value && !!props.error && props.errorTone === 'warning')
const blockedCount = computed(() => props.report?.blocked.length ?? 0)
const translationRefused = computed(
  () => canDeleteTranslationOnly.value && (props.report?.translation?.length ?? 0) > 0,
)
const onlyTranslation = computed(
  () => props.report?.translation?.some((refusal) => refusal.reason === 'lastTranslation') === true,
)
const translationBlocked = computed(
  () => translationRefused.value || (props.report?.translation === undefined && props.translationLive === true),
)
const entryBlocked = computed(() => blockedCount.value > 0 && blockedCount.value === props.report?.count)
const blocked = computed(() => entryBlocked.value && (!canDeleteTranslationOnly.value || translationRefused.value))
const reasonUnnamed = computed(() => translationRefused.value && !namesReason(props.report?.translation ?? []))
const nothingLeft = computed(() => translationRefused.value && !props.canDeleteAll)
const nothingKnown = computed(() => props.report === null && props.leftOut.length > 0)
const closeOnly = computed(
  () => refused.value || declined.value || blocked.value || nothingLeft.value || nothingKnown.value,
)
function deleteQuestion(): string {
  if (several.value) {
    const n = formatCount(going.value, lang.value)
    if (uncertain.value) return t(`list.deleteTitleUpTo_${pluralRule(lang.value, going.value)}`, { n })
    if (going.value !== 1) return t('list.deleteTitleMany', { n })
    const { order = [], blocked: staying = [] } = props.report ?? {}
    const one = order.find((id) => !staying.some((entry) => entry.id === id))
    const name = one === undefined ? undefined : props.nameOf?.(one)
    return name ? t('list.deleteTitleNamed', { name }) : t('list.deleteTitleOne')
  }
  if (props.name) return t('list.deleteTitleNamed', { name: props.name })
  return t(props.report?.count === 1 ? 'list.deleteTitleOne' : 'list.deleteTitlePending')
}
function refusedTitle(): string {
  if (props.done > 0) return t('media.remove.title.partlyMoved')
  const one = (props.conflicts?.length ?? 1) <= 1 && !several.value
  return props.name && one ? t('list.deleteRefusedTitleNamed', { name: props.name }) : t('list.deleteRefusedTitle')
}
const running = computed(() => props.busy === true && !closeOnly.value && !props.failures.length && !props.startFailure)
const title = computed(() => {
  if (props.failures.length) return run.value.title
  if ((blocked.value || nothingLeft.value || nothingKnown.value) && !refused.value && !declined.value)
    return props.name && props.report?.count === 1
      ? t('list.deleteBlockedTitleNamed', { name: props.name })
      : t('list.deleteBlockedTitle')
  if (!declined.value && !refused.value) return deleteQuestion()
  return refusedTitle()
})

const refusedText = computed((): DisplayText => {
  const refs = props.conflicts?.flatMap((conflict) => conflict.refs) ?? []
  if (refs.every(isMountOnlyReferrer))
    return { message: t('list.deleteRefusedMounted'), fix: t('list.deleteRefusedMounted.fix') }
  if (!refs.some(isMountReferrer)) return { message: t('list.deleteRefused'), fix: t('list.deleteRefused.fix') }
  return {
    message: `${t('list.deleteRefused')} ${t('list.deleteRefusedMountedAlso')}`,
    fix: `${t('list.deleteRefused.fix')} ${t('list.deleteRefusedMounted.fix')}`,
  }
})

const uncertain = computed(
  () => props.report !== null && props.report.verifiable && (!props.report.checked || props.report.undecided),
)
const several = computed(() => (props.report?.count ?? 0) > 1)
const going = computed(() => (props.report?.count ?? 0) - blockedCount.value)
const severalGo = computed(() => several.value && going.value !== 1)
const confirmLabel = computed(() => {
  if (running.value) return t('list.deleteRunning')
  if (!severalGo.value) return t('common.delete')
  return t(uncertain.value ? 'list.confirmDeleteUpTo' : 'list.confirmDeleteEntries', {
    n: formatCount(going.value, lang.value),
  })
})
const summary = computed(() => {
  if (severalGo.value) return t(trash.value ? 'list.trashSummaryPlural' : 'list.deleteSummaryIrreversible')
  if (trash.value)
    return t(
      (props.translation?.others.length === 0 && !props.translation.begun?.length) || siteLocales.value.length === 1
        ? 'list.trashSummaryOnly'
        : 'list.trashSummary',
    )
  return t(props.name || several.value ? 'list.deleteSummaryIrreversible' : 'list.deleteSummary')
})

const canDeleteTranslationOnly = computed(() => (props.translation?.others.length ?? 0) > 0)
const localeLabel = computed(() => props.translation?.locale.toUpperCase() ?? '')
const allLocales = computed(() =>
  props.translation ? [props.translation.locale, ...props.translation.others, ...(props.translation.begun ?? [])] : [],
)
const allLocalesLabel = computed(() => allLocales.value.map((locale) => locale.toUpperCase()).join(', '))

const allBlocked = computed(() => blockedCount.value > 0)
const caution = computed((): DisplayText | null => {
  const report = props.report
  if (!report?.verifiable) return null
  if (report.pause) {
    const said = pauseText(t, report.pause)
    return canDeleteTranslationOnly.value && !translationBlocked.value
      ? { ...said, message: `${said.message} ${t('pause.translationStill')}` }
      : said
  }
  if (!report.checked) {
    const n = report.unverified ?? report.count
    const single = canDeleteTranslationOnly.value ? 'list.deleteRefsUnverifiedAll' : 'list.deleteRefsUnverified'
    return {
      message: several.value
        ? t(`list.deleteRefsUnverified_${pluralRule(lang.value, n)}`, { n: formatCount(n, lang.value) })
        : t(single),
      fix: t('list.deleteRefsUnverified.fix'),
    }
  }
  if (!report.undecided || report.unknown.length > 0) return null
  return t(severalGo.value ? 'list.deleteUndecidedPlural' : 'list.deleteUndecided')
})

const pauseId = useId()
const paused = computed(() => (props.open && !closeOnly.value ? (props.report?.pause ?? null) : null))
const lock = computed(() => (paused.value === null ? {} : { 'aria-disabled': true, 'aria-describedby': pauseId }))

const signedOut = computed(() => props.sessionExpired || props.report?.sessionExpired === true)
const disabled = computed(() => props.busy || signedOut.value)
const goingOffline = computed(() => (props.report?.offline ?? 0) > 0 || (props.report?.unknownState ?? 0) > 0)
const hasCopy = computed(() => (props.facts?.copies ?? 0) > 0 || props.report?.shownCopy === true)
const choicesInBody = computed(
  () =>
    (props.workflow === true || goingOffline.value || hasCopy.value) &&
    props.report !== null &&
    canDeleteTranslationOnly.value &&
    !closeOnly.value,
)

const questionFacts = computed(() => (props.facts && choicesInBody.value ? { ...props.facts, copies: 0 } : props.facts))

const stayButton = ref<{ focus: () => void } | null>(null)
watch(
  [() => props.changed, () => props.failures.length > 0 || closeOnly.value],
  ([changed, ended], [changedBefore, endedBefore]) => {
    if (props.open && ((changed && changed !== changedBefore) || (ended && !endedBefore)))
      void nextTick(() => stayButton.value?.focus())
  },
)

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
    <KestrelUiAlert
      v-else-if="refused && collection && conflicts"
      variant="warning"
      live="off"
      class="collection-delete__warn"
    >
      <KestrelUiMessageLines :text="refusedText" alert>
        <template #facts><KestrelCollectionDeleteRefused :collection="collection" :conflicts="conflicts" /></template>
      </KestrelUiMessageLines>
    </KestrelUiAlert>
    <KestrelSessionExpiredNotice
      v-else-if="declined && signedOut"
      class="collection-delete__warn"
      :text="error || undefined"
    />
    <KestrelUiAlert v-else-if="declined" variant="warning" class="collection-delete__warn"
      ><KestrelUiMessageLines :text="error"
    /></KestrelUiAlert>
    <div v-else class="ui-dialog__stack">
      <KestrelUiAlert v-if="changed" variant="warning" class="collection-delete__warn" data-test="delete-changed"
        ><KestrelUiMessageLines :text="changed"
      /></KestrelUiAlert>
      <KestrelPresenceNote v-if="collection" :names="present" :collection="collection" />
      <template v-if="translation">
        <p v-if="translationRefused && !onlyTranslation && !reasonUnnamed">
          {{ t('list.translationRefusedIntro', { locale: localeLabel, n: allLocales.length }) }}
        </p>
        <p v-else-if="canDeleteTranslationOnly && !translationRefused">
          {{
            t(trash ? 'list.trashTranslationIntro' : 'list.deleteTranslationIntro', {
              locale: localeLabel,
              n: allLocales.length,
            })
          }}
        </p>
        <p v-else-if="!canDeleteTranslationOnly && !blocked && translation.begun?.length">
          {{
            t('list.deleteOnlyPresentNote', {
              locale: localeLabel,
              locales: translation.begun.join(', ').toUpperCase(),
            })
          }}
        </p>
        <p v-else-if="!canDeleteTranslationOnly && !blocked">{{ t('list.deleteLastTranslationNote') }}</p>
        <KestrelCollectionDeleteTranslationReasons
          v-if="translationRefused && report?.translation"
          :refusals="report.translation"
          :locale="translation.locale"
        />
        <KestrelUiAlert v-else-if="translationBlocked && canDeleteTranslationOnly" variant="warning"
          ><KestrelUiMessageLines
            :text="{ message: t('list.deleteTranslationLive'), fix: t('list.deleteTranslationLive.fix') }"
        /></KestrelUiAlert>
        <p v-if="translationRefused && canDeleteAll && !closeOnly">
          {{ trash ? t('list.trashWholeNote') : t('list.deleteWholeIrreversible') }}
        </p>
      </template>
      <p v-if="report && !canDeleteTranslationOnly && !blocked">{{ summary }}</p>
      <p v-if="trash && until && report && !closeOnly">{{ until }}</p>
      <KestrelCollectionOfflineWarning
        v-if="!choicesInBody && !closeOnly && canDeleteAll && !(canDeleteTranslationOnly && allBlocked)"
        :count="report?.offline ?? 0"
        :unknown="report?.unknownState ?? 0"
        :single="report?.count === 1"
        :languages="report?.offlineLocales"
      />
      <KestrelCollectionCopyLoss
        v-if="questionFacts && !trash && !closeOnly"
        :count="questionFacts.copies ?? 0"
        :unknown="questionFacts.copiesUnknown"
        :single="!several"
      />
      <p v-if="workflow && report && !blocked && !canDeleteTranslationOnly">{{ t('list.deleteWorkflowNote') }}</p>
      <KestrelSessionExpiredNotice v-if="signedOut" class="collection-delete__caution" />
      <KestrelPauseAlert
        :id="paused ? pauseId : undefined"
        :pause="paused"
        :text="signedOut ? null : caution"
        class="collection-delete__caution"
        @again="emit('retryPause')"
      />
      <KestrelCollectionSelectionFacts
        v-if="questionFacts && !closeOnly"
        :facts="questionFacts"
        :action="trash ? 'trash' : 'delete'"
        :label="t('common.delete')"
        :count="going"
      />
      <KestrelCollectionLeftOut :entries="leftOut" :action="t('common.delete')" />
      <KestrelCollectionDeleteReasons
        v-if="report"
        :report="report"
        :chosen="facts?.chosen"
        :collection="collection"
        :name-of="nameOf"
        :translation-only="canDeleteTranslationOnly"
        :name="name"
        :trash="trash"
        :changed="!!changed"
      />

      <ul v-if="choicesInBody" class="collection-delete__choices" role="list">
        <li class="collection-delete__choice">
          <KestrelUiButton
            variant="danger-primary"
            :disabled="disabled || translationBlocked"
            @click="emit('confirmTranslation')"
            >{{ t('list.deleteTranslationOnly', { locale: localeLabel }) }}</KestrelUiButton
          >
          <p v-if="workflow">{{ t('list.deleteWorkflowTranslation') }}</p>
          <KestrelUiAlert v-if="report?.shownLive && !translationBlocked" variant="warning">{{
            t('list.offlineTranslation', { locale: localeLabel })
          }}</KestrelUiAlert>
          <template v-if="report?.shownCopy && !translationBlocked">
            <p v-if="trash">{{ t('list.copies.trashTranslation', { locale: localeLabel }) }}</p>
            <KestrelUiAlert v-else variant="warning">{{
              t('list.copiesLostTranslation', { locale: localeLabel })
            }}</KestrelUiAlert>
          </template>
        </li>
        <li v-if="canDeleteAll" class="collection-delete__choice">
          <KestrelUiButton
            v-bind="lock"
            variant="danger-ghost"
            :disabled="disabled || allBlocked"
            @click="emit('confirm')"
            >{{ t('list.deleteAllLocales', { locales: allLocalesLabel }) }}</KestrelUiButton
          >
          <p v-if="workflow">{{ t('list.deleteWorkflowAll') }}</p>
          <template v-if="!allBlocked">
            <KestrelCollectionOfflineWarning
              :count="report?.offline ?? 0"
              :unknown="report?.unknownState ?? 0"
              :single="report?.count === 1"
              :languages="report?.offlineLocales"
            />
            <template v-if="facts?.copies">
              <p v-if="trash">{{ t('list.copies.trash_single') }}</p>
              <KestrelCollectionCopyLoss v-else :count="facts.copies" single />
            </template>
          </template>
        </li>
      </ul>

      <template v-if="!signedOut">
        <KestrelUiAlert v-if="error" variant="error" class="collection-delete__warn"
          ><KestrelUiMessageLines :text="error"
        /></KestrelUiAlert>
        <KestrelBulkStartFailure v-if="startFailure" :failure="startFailure" />
      </template>
    </div>
    <KestrelUiLiveStatus :message="outcome" />
    <template #footer>
      <KestrelUiDialogCancel
        ref="stayButton"
        :alone="failures.length ? triable === 0 : closeOnly"
        :disabled="busy"
        :label="failures.length || closeOnly ? t('list.close') : undefined"
        @cancel="emit('update:open', false)"
      />
      <KestrelUiButton v-if="triable" variant="primary" :loading="busy" @click="emit('confirm')">{{
        triable === 1 ? t('common.retry') : t('list.retryEntries', { n: triable })
      }}</KestrelUiButton>
      <template v-else-if="failures.length || closeOnly" />
      <template v-else-if="canDeleteTranslationOnly">
        <KestrelUiButton
          v-if="!choicesInBody"
          variant="danger-primary"
          :loading="busy"
          :disabled="disabled || translationBlocked"
          @click="emit('confirmTranslation')"
        >
          {{ t('list.deleteTranslationOnly', { locale: localeLabel }) }}
        </KestrelUiButton>
        <KestrelUiButton
          v-if="canDeleteAll && !choicesInBody"
          v-bind="lock"
          variant="danger-ghost"
          :loading="busy"
          :disabled="disabled || allBlocked"
          @click="emit('confirm')"
        >
          {{ t('list.deleteAllLocales', { locales: allLocalesLabel }) }}
        </KestrelUiButton>
      </template>
      <KestrelUiButton
        v-else-if="canDeleteAll"
        v-bind="lock"
        variant="danger-primary"
        :loading="busy"
        :disabled="disabled"
        @click="emit('confirm')"
        >{{ confirmLabel }}</KestrelUiButton
      >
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
  p {
    margin: 0;
  }
}
</style>
