<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, toRef, watch } from 'vue'
import type { MediaItem } from '#kestrel-admin/types/api'
import { useMediaReplace } from '../composables/useMediaReplace'
import { typeLabel } from '../utils/library'
import { fileReplaceQuestion } from '../utils/questions'
import { leavesContent } from '../utils/route-update'
import { useUnsavedGuard } from '#kestrel-admin/composables/useUnsavedGuard'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ open: boolean; file: MediaItem | null }>()
const emit = defineEmits<{ 'update:open': [boolean]; replaced: [MediaItem]; changed: [MediaItem]; gone: [] }>()
const { t } = useT()
const { formatSize } = useAdminFormat()

const type = computed(() => (props.file ? typeLabel(props.file, t('media.typeFile')) : ''))
const isImage = computed(() => props.file?.contentType.startsWith('image/') ?? false)
const accept = computed(() => props.file?.contentType ?? undefined)
const picker = ref<{ open: () => void } | null>(null)
const cancelButton = ref<{ focus: () => void } | null>(null)
const body = ref<HTMLElement | null>(null)

const replace = useMediaReplace(
  toRef(props, 'file'),
  toRef(props, 'open'),
  type,
  (item) => {
    emit('replaced', item)
    emit('update:open', false)
  },
  () => emit('gone'),
  (item) => emit('changed', item),
)
const { chosen, busy, percent, repeat, error, tone, signedOut, gone, canSubmit } = replace
useUnsavedGuard(
  () => props.open && busy.value,
  () => fileReplaceQuestion(t),
  { updateDrops: leavesContent },
)

function onReturn(): void {
  if (document.visibilityState === 'visible') void replace.recheckSession()
}
onMounted(() => {
  window.addEventListener('focus', onReturn, { passive: true })
  document.addEventListener('visibilitychange', onReturn, { passive: true })
})
onUnmounted(() => {
  window.removeEventListener('focus', onReturn)
  document.removeEventListener('visibilitychange', onReturn)
})

watch([error, busy, () => repeat.value !== null], async () => {
  await nextTick()
  body.value
    ?.querySelector('[data-test="media-replace-error"], .media-replace__progress')
    ?.scrollIntoView?.({ block: 'nearest' })
})

function onOpenChange(value: boolean): void {
  if (!value && busy.value) {
    replace.cancel()
    return
  }
  emit('update:open', value)
}

function onOpenAutoFocus(event: Event): void {
  event.preventDefault()
  cancelButton.value?.focus()
}
</script>

<template>
  <KestrelUiDialog
    :open="open"
    nested
    :title="t('mediaReplace.title', { name: file?.filename ?? '' })"
    :title-file="file?.filename"
    @update:open="onOpenChange"
    @open-auto-focus="onOpenAutoFocus"
  >
    <div v-if="file" ref="body" class="media-replace" data-test="media-replace">
      <p class="media-replace__warning" data-test="media-replace-warning">{{ t('mediaReplace.warning') }}</p>
      <KestrelUiRowList class="media-replace__effects">
        <li>{{ t('mediaReplace.effectReferences') }}</li>
        <li v-if="isImage">{{ t('mediaReplace.effectVariants') }}</li>
        <li>{{ t('mediaReplace.effectType', { type }) }}</li>
        <li>{{ t('mediaReplace.effectCache') }}</li>
      </KestrelUiRowList>
      <div class="media-replace__pick">
        <span class="media-replace__label" id="media-replace-label">{{ t('mediaReplace.field') }}</span>
        <div class="media-replace__row">
          <KestrelUiButton
            icon="upload"
            :disabled="busy || gone"
            aria-describedby="media-replace-label media-replace-chosen"
            data-test="media-replace-choose"
            @click="picker?.open()"
            >{{ chosen ? t('mediaReplace.chooseAnother') : t('mediaReplace.choose') }}</KestrelUiButton
          >
          <span id="media-replace-chosen" class="media-replace__chosen" data-test="media-replace-chosen">
            <template v-if="chosen">
              <KestrelUiClipped class="media-replace__name" :text="chosen.name" />
              <span class="media-replace__size">({{ formatSize(chosen.size) }})</span>
            </template>
            <template v-else>{{ t('mediaReplace.none') }}</template>
          </span>
        </div>
        <KestrelUiFileInput ref="picker" :accept="accept" :disabled="busy || gone" @select="replace.choose" />
      </div>
      <div v-if="busy" class="media-replace__progress">
        <KestrelUiProgress
          :value="percent"
          :label="t('mediaReplace.sending')"
          :value-text="t('mediaReplace.progress', { percent })"
        />
        <p class="media-replace__muted" aria-hidden="true">{{ t('mediaReplace.progress', { percent }) }}</p>
        <KestrelUploadBusyNote :retry="repeat" />
      </div>
      <KestrelSessionExpiredNotice v-if="signedOut" data-test="media-replace-session" />
      <KestrelUiAlert v-else-if="error" :variant="tone ?? 'error'" data-test="media-replace-error"
        ><KestrelUiMessageLines :text="error"
      /></KestrelUiAlert>
    </div>
    <template #footer>
      <KestrelUiDialogCancel
        ref="cancelButton"
        :alone="gone"
        data-test="media-replace-cancel"
        :label="busy ? t('mediaReplace.stop') : gone ? t('common.close') : undefined"
        @cancel="onOpenChange(false)"
      />
      <KestrelUiButton
        v-if="!gone"
        variant="danger-primary"
        :loading="busy"
        :disabled="!canSubmit"
        data-test="media-replace-confirm"
        @click="replace.submit"
        >{{ t('mediaReplace.confirm') }}</KestrelUiButton
      >
    </template>
  </KestrelUiDialog>
</template>

<style lang="scss" scoped>
.media-replace {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-8);
  min-width: 0;
}
.media-replace__effects {
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);
  color: var(--k-text-secondary);
}
.media-replace__warning {
  margin: 0;
}
.media-replace__effects li {
  padding-block: var(--k-space-6);
}
.media-replace__progress {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-4);
}
.media-replace__muted {
  margin: 0;
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);
  color: var(--k-text-secondary);
}
.media-replace__pick {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-4);
}
.media-replace__label {
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);
  font-weight: var(--k-weight-medium);
  color: var(--k-text-secondary);
}
.media-replace__row {
  display: flex;
  align-items: center;
  gap: var(--k-space-8);
  flex-wrap: wrap;
  min-width: 0;
}
.media-replace__chosen {
  min-width: 0;
  display: flex;
  column-gap: var(--k-space-4);
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);
}
.media-replace__size {
  flex: none;
  color: var(--k-text-secondary);
}
</style>
