<script setup lang="ts">
import { computed } from 'vue'
import type { UploadItem } from '../composables/useMediaUpload'
import { uploadStateView, type UploadVariantPhase } from '../utils/upload-state'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { errorIdOf } from '#kestrel-admin/utils/api-failure'
import { useT } from '#kestrel-admin/composables/useT'
import { canRetryVariants } from '#kestrel-admin/utils/variant-state'

const props = defineProps<{ item: UploadItem; preview?: string; retryable?: boolean; cancellable?: boolean; dismissible?: boolean; framed?: boolean; variants?: UploadVariantPhase }>()
const emit = defineEmits<{ retry: [id: string]; cancel: [id: string]; dismiss: [id: string] }>()
const { t } = useT()
const { formatSize } = useAdminFormat()
const capabilities = useCapabilities()

const canRetry = computed(() => canRetryVariants(capabilities))
const view = computed(() => uploadStateView(props.item, t, props.variants ? { phase: props.variants, canRetry: canRetry.value } : undefined))
const fallbackIcon = computed(() => (props.item.file.type.startsWith('image/') ? 'image' : 'file-text'))
const errorId = computed(() => (props.item.status === 'failed' ? errorIdOf(props.item) : undefined))
</script>

<template>
  <KestrelUiProgressRow
    class="media-upload-row"
    :title="item.filename"
    :meta="formatSize(item.file.size)"
    :status="view.status"
    :progress="view.progress"
    :message="view.message"
    :tone="view.tone"
    :framed="framed"
  >
    <template #leading>
      <img v-if="preview && item.status !== 'skipped'" :src="preview" alt="">
      <KestrelUiIcon v-else :name="fallbackIcon" :size="16" />
    </template>
    <template v-if="retryable || cancellable || dismissible || errorId" #actions>
      <KestrelErrorIdCopy v-if="errorId" :id="errorId" />
      <KestrelUiTooltip v-if="retryable">
        <KestrelUiButton
          class="media-upload-row__retry"
          variant="icon"
          :size="framed ? 'sm' : 'md'"
          icon="rotate-cw"
          :aria-label="t('media.upload.retryName', { name: item.filename })"
          @click="emit('retry', item.id)"
        />
        <template #content>{{ t('common.retry') }}</template>
      </KestrelUiTooltip>
      <KestrelUiTooltip v-if="cancellable">
        <KestrelUiButton
          variant="icon"
          :size="framed ? 'sm' : 'md'"
          icon="x"
          :aria-label="t('media.upload.cancelName', { name: item.filename })"
          :aria-disabled="item.status === 'processing' || undefined"
          @click="emit('cancel', item.id)"
        />
        <template #content>{{ t('common.cancel') }}</template>
      </KestrelUiTooltip>
      <KestrelUiTooltip v-if="dismissible">
        <KestrelUiButton
          variant="icon"
          :size="framed ? 'sm' : 'md'"
          icon="x"
          :aria-label="t('media.upload.dismiss', { name: item.filename })"
          @click="emit('dismiss', item.id)"
        />
        <template #content>{{ t('toast.dismiss') }}</template>
      </KestrelUiTooltip>
    </template>
  </KestrelUiProgressRow>
</template>
