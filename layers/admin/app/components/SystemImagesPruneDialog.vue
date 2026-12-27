<script setup lang="ts">
import type { PrunePreview } from '#kestrel-admin/actions/system'
import { useT } from '#kestrel-admin/composables/useT'
import type { DisplayText } from '#kestrel-admin/utils/display-text'

const props = defineProps<{ target: PrunePreview | null; busy: boolean; error: DisplayText | null }>()
const emit = defineEmits<{ close: []; confirm: [] }>()

const { t } = useT()

const count = computed(() => props.target?.sizes.length ?? 0)
const question = computed(() =>
  props.target
    ? t(count.value === 1 ? 'images.pruneConfirm_one' : 'images.pruneConfirm_other', {
        n: count.value,
        variants: props.target.variants,
      }) + ` ${t('common.irreversible')}`
    : '',
)

function onOpenChange(open: boolean) {
  if (!open && !props.busy) emit('close')
}
</script>

<template>
  <KestrelUiDialog
    :open="target !== null"
    :title="t(count === 1 ? 'images.pruneTitle_one' : 'images.pruneTitle_other', { n: count })"
    :description="question"
    :locked="busy"
    @update:open="onOpenChange"
  >
    <div v-if="target" class="ui-dialog__stack">
      <p class="prune-dialog__sizes">
        {{ t(count === 1 ? 'images.pruneSizes_one' : 'images.pruneSizes_other') }}
        <template v-for="(size, i) in target.sizes" :key="size"
          ><span class="prune-dialog__size">{{ size }}{{ i < target.sizes.length - 1 ? ',' : '' }}</span
          >{{ ' ' }}</template
        >
      </p>
      <KestrelUiAlert variant="warning" live="off">{{ t('images.prunePublishedLoss') }}</KestrelUiAlert>
      <KestrelUiAlert v-if="error" variant="error"><KestrelUiMessageLines :text="error" /></KestrelUiAlert>
    </div>
    <template #footer>
      <KestrelUiDialogCancel :disabled="busy" @cancel="emit('close')" />
      <KestrelUiButton variant="danger-primary" :loading="busy" @click="emit('confirm')">{{
        busy ? t('list.deleteRunning') : count === 1 ? t('trash.purge') : t('images.pruneConfirmAction', { n: count })
      }}</KestrelUiButton>
    </template>
  </KestrelUiDialog>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .prune-dialog__sizes {
    margin: 0;
  }

  .prune-dialog__size {
    display: inline-block;
    max-inline-size: 100%;
    overflow-wrap: anywhere;
  }
}
</style>
