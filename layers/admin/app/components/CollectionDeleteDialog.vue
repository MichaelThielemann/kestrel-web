<script setup lang="ts">
import { computed, onMounted, onUnmounted } from 'vue'
import type { ReferenceTo } from '#kestrel-admin/types/api'
import type { BatchDeleteReport } from '../utils/collection-ops'
import { uniquePages } from '../utils/media-removal'

export interface TranslationScope {
  locale: string
  others: string[]
  defaultLocale: string
}

const props = withDefaults(defineProps<{
  open: boolean
  report: BatchDeleteReport | null
  busy?: boolean
  error?: string | null
  translation?: TranslationScope
  canDeleteAll?: boolean
  sessionExpired?: boolean
  conflict?: ReferenceTo[]
}>(), { canDeleteAll: true })
const emit = defineEmits<{ confirm: []; confirmTranslation: []; recheck: []; 'update:open': [boolean] }>()

const { t } = useT()
const REF_PREVIEW = 5

const canDeleteTranslationOnly = computed(() => (props.translation?.others.length ?? 0) > 0)
const localeLabel = computed(() => props.translation?.locale.toUpperCase() ?? '')
const allLocales = computed(() => (props.translation ? [props.translation.locale, ...props.translation.others] : []))
const allLocalesLabel = computed(() => allLocales.value.map((locale) => locale.toUpperCase()).join(', '))

const signedOut = computed(() => props.sessionExpired || props.report?.sessionExpired === true)
const blocked = computed(() => props.busy || signedOut.value)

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
  <KestrelUiDialog :open="open" :title="t('common.delete')" @update:open="(v) => emit('update:open', v)">
    <template v-if="translation">
      <p v-if="canDeleteTranslationOnly">{{ t('list.deleteTranslationIntro', { locale: localeLabel, n: allLocales.length }) }}</p>
      <KestrelUiAlert v-else variant="warning">{{ t('list.deleteLastTranslationNote') }}</KestrelUiAlert>
    </template>
    <p v-if="report">{{ t('list.deleteSummary', { n: report.count }) }}</p>
    <KestrelUiAlert v-if="report && report.referencedCount > 0" variant="warning" class="collection-delete__warn">
      <p>{{ t('list.deleteReferrersWarn', { n: report.referencedCount }) }}</p>
      <p class="collection-delete__refs">{{ t('refs.referencedBy', { n: uniquePages(report.references).length }) }}</p>
      <KestrelReferrerList :refs="report.references" :limit="REF_PREVIEW" />
    </KestrelUiAlert>

    <KestrelSessionExpiredNotice v-if="signedOut" boxed class="collection-delete__caution" :text="t('error.sessionExpired')" />
    <template v-else>
      <KestrelUiAlert v-if="report && report.verifiable && report.checked === false" variant="warning" class="collection-delete__caution">
        {{ t('list.deleteRefsUnverified') }}
      </KestrelUiAlert>
      <KestrelUiAlert v-if="conflict?.length" variant="warning" class="collection-delete__warn">
        <p class="collection-delete__refs">{{ t('refs.conflictAfterPrecheck') }}</p>
        <KestrelReferrerList :refs="conflict" :limit="REF_PREVIEW" />
      </KestrelUiAlert>
      <KestrelUiAlert v-else-if="error" variant="error">{{ error }}</KestrelUiAlert>
    </template>
    <template #footer>
      <KestrelUiButton variant="ghost" :disabled="busy" @click="emit('update:open', false)">{{ t('common.cancel') }}</KestrelUiButton>
      <template v-if="canDeleteTranslationOnly">
        <KestrelUiButton variant="danger" :disabled="blocked" @click="emit('confirmTranslation')">
          {{ t('list.deleteTranslationOnly', { locale: localeLabel }) }}
        </KestrelUiButton>
        <KestrelUiButton v-if="canDeleteAll" variant="danger-ghost" :disabled="blocked" @click="emit('confirm')">
          {{ t('list.deleteAllLocales', { locales: allLocalesLabel }) }}
        </KestrelUiButton>
      </template>
      <KestrelUiButton v-else-if="canDeleteAll" variant="danger" :disabled="blocked" @click="emit('confirm')">{{ t('common.delete') }}</KestrelUiButton>
    </template>
  </KestrelUiDialog>
</template>

<style lang="scss" scoped>
.collection-delete__warn {
  margin-top: var(--space-3);

  p { margin: 0; }
}
.collection-delete__refs { margin: var(--space-2) 0 var(--space-1); }
</style>
