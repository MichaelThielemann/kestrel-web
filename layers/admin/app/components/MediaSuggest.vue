<script setup lang="ts">
import { computed } from 'vue'
import type {
  SuggestionFailure,
  SuggestionOutdated,
  SuggestionPhase,
  SuggestionStage,
} from '#kestrel-admin/composables/useTextSuggestions'
import type { SuggestionProgress } from '../utils/text-suggestions'
import type { DisplayText } from '#kestrel-admin/utils/display-text'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  phase: SuggestionPhase
  failure: SuggestionFailure
  progress: SuggestionProgress | null
  stage: SuggestionStage
  bytes: number
  note: boolean
  outdated: SuggestionOutdated | null
  refused: boolean
  announcement: string
  disabled?: boolean
}>()
const emit = defineEmits<{ request: []; confirm: []; cancel: [] }>()
const { t } = useT()
const { formatSize } = useAdminFormat()

const working = computed(() => props.phase === 'checking' || props.phase === 'loading')
const downloading = computed(() => working.value && props.stage === 'download')
const percent = computed(() => {
  const { loaded, total } = props.progress ?? { loaded: 0 }
  return total !== undefined && total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : undefined
})
const sizeText = computed(() => {
  if (!props.progress || !downloading.value) return undefined
  const { loaded, total } = props.progress
  return total !== undefined && total > 0
    ? t('mediaSuggest.progressSize', { loaded: formatSize(loaded), total: formatSize(total) })
    : t('mediaSuggest.progressLoaded', { loaded: formatSize(loaded) })
})
const title = computed(() => t(downloading.value ? 'mediaSuggest.loadingDownload' : 'mediaSuggest.loadingSuggest'))
const bar = computed(() => ({
  label: title.value,
  ...(downloading.value && percent.value !== undefined
    ? {
        value: percent.value,
        valueText: [t('mediaSuggest.progressValue', { percent: percent.value }), sizeText.value]
          .filter(Boolean)
          .join(', '),
      }
    : {}),
}))
const failureText = computed<DisplayText>(() => {
  const key = `mediaSuggest.failure.${props.refused ? 'unsupported' : props.failure.kind}`
  const said = { message: t(key), fix: t(`${key}.fix`) }
  const id = props.failure.errorId
  return id ? { ...said, technical: [{ text: t('error.idSegment', { id }), errorId: id }] } : said
})
const outdatedText = computed<DisplayText | null>(() => {
  if (!props.outdated) return null
  const key = `mediaSuggest.outdated.${props.outdated}` as const
  const fix = props.refused
    ? t(`mediaSuggest.outdated.${props.outdated === 'taken' ? 'taken' : 'offers'}.fixUnsupported`)
    : t(`${key}.fix`)
  return { message: t(key), fix }
})
const refusal = computed(() => props.refused || props.failure.kind !== 'unavailable')
</script>

<template>
  <div class="media-suggest" data-test="media-suggest">
    <KestrelUiLiveStatus :message="announcement" />
    <KestrelUiButton
      v-if="phase === 'idle' || phase === 'empty' || phase === 'same' || phase === 'failed'"
      size="sm"
      icon="sparkles"
      :disabled="disabled || refused"
      :aria-describedby="refused ? 'media-suggest-refusal' : undefined"
      data-test="suggest-request"
      @click="emit('request')"
      >{{ t(phase === 'failed' && !refused ? 'mediaSuggest.retry' : 'mediaSuggest.request') }}</KestrelUiButton
    >

    <KestrelUiAlert v-if="phase === 'confirm'" variant="info" live="off" data-test="suggest-confirm">
      <p class="media-suggest__text">{{ t('mediaSuggest.confirm', { size: formatSize(bytes) }) }}</p>
      <template #actions>
        <KestrelUiButton size="sm" variant="primary" data-test="suggest-confirm-go" @click="emit('confirm')">{{
          t('mediaSuggest.confirmGo')
        }}</KestrelUiButton>
        <KestrelUiButton size="sm" data-test="suggest-cancel" @click="emit('cancel')">{{
          t('common.cancel')
        }}</KestrelUiButton>
      </template>
    </KestrelUiAlert>

    <KestrelUiProgressRow
      v-if="working"
      class="media-suggest__loading"
      :title="title"
      :meta="sizeText"
      :progress="bar"
      data-test="suggest-loading"
    >
      <template #actions
        ><KestrelUiButton size="sm" data-test="suggest-cancel" @click="emit('cancel')">{{
          t('common.cancel')
        }}</KestrelUiButton></template
      >
    </KestrelUiProgressRow>

    <KestrelUiAlert v-if="phase === 'empty'" variant="info" data-test="suggest-empty">{{
      t('mediaSuggest.empty')
    }}</KestrelUiAlert>
    <KestrelUiAlert v-if="phase === 'same'" variant="info" data-test="suggest-same">{{
      t('mediaSuggest.same')
    }}</KestrelUiAlert>
    <KestrelUiAlert
      v-if="phase === 'failed' || (refused && !working && phase !== 'confirm')"
      id="media-suggest-refusal"
      tabindex="-1"
      :variant="refusal ? 'warning' : 'error'"
      :data-test="refusal ? 'suggest-refused' : 'suggest-failed'"
      ><KestrelUiMessageLines :text="failureText"
    /></KestrelUiAlert>
    <KestrelUiAlert v-if="outdatedText && !working" variant="warning" data-test="suggest-outdated"
      ><KestrelUiMessageLines :text="outdatedText"
    /></KestrelUiAlert>
    <KestrelUiAlert
      v-else-if="note && !working && phase !== 'confirm'"
      variant="info"
      live="off"
      data-test="suggest-note"
      >{{ t('mediaSuggest.note') }}</KestrelUiAlert
    >
  </div>
</template>

<style lang="scss" scoped>
.media-suggest {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--k-space-8);
  min-width: 0;
}
.media-suggest > * {
  max-width: 100%;
}
.media-suggest__text {
  margin: 0;
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);
}
.media-suggest__loading {
  width: 100%;
}
.media-suggest > .ui-alert {
  width: 100%;
}
</style>
