<script setup lang="ts">
import type { PrunePreview } from '#kestrel-admin/actions/system'
import { useT } from '#kestrel-admin/composables/useT'
import type { DisplayText } from '#kestrel-admin/utils/display-text'

const props = defineProps<{ target: PrunePreview | null; busy: boolean; error: DisplayText | null }>()
const emit = defineEmits<{ close: []; confirm: [] }>()

const { t } = useT()

const SHOWN_SIZES = 6

const count = computed(() => props.target?.sizes.length ?? 0)
const question = computed(() => props.target
  ? t(count.value === 1 ? 'images.pruneConfirm_one' : 'images.pruneConfirm_other', { n: count.value, variants: props.target.variants })
  : '')
const sizeList = computed(() => {
  const sizes = props.target?.sizes ?? []
  const shown = sizes.length > SHOWN_SIZES ? sizes.slice(0, SHOWN_SIZES - 1) : sizes
  const rest = sizes.length - shown.length
  const names = shown.join(', ')
  return rest > 0 ? `${names} ${t('images.pruneMoreSizes', { n: rest })}` : names
})

function onOpenChange(open: boolean) {
  if (!open && !props.busy) emit('close')
}
</script>

<template>
  <KestrelUiDialog :open="target !== null" :title="t('images.pruneOrphans')" :description="question" :locked="busy" @update:open="onOpenChange">
    <div v-if="target" class="ui-dialog__stack">
      <p class="prune-dialog__sizes">{{ t(count === 1 ? 'images.pruneSizes_one' : 'images.pruneSizes_other', { sizes: sizeList }) }}</p>
      <KestrelUiAlert variant="warning" live="off">{{ t('images.prunePublishedLoss') }}</KestrelUiAlert>
      <KestrelUiAlert v-if="error" variant="error"><KestrelUiMessageLines :text="error" /></KestrelUiAlert>
    </div>
    <template #footer>
      <KestrelUiButton variant="ghost" :disabled="busy" @click="emit('close')">{{ t('common.cancel') }}</KestrelUiButton>
      <KestrelUiButton variant="danger-primary" :loading="busy" @click="emit('confirm')">{{ t('images.pruneOrphans') }}</KestrelUiButton>
    </template>
  </KestrelUiDialog>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .prune-dialog__sizes {
    margin: 0;
    overflow-wrap: anywhere;
  }
}
</style>
