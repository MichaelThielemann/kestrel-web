<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ name: string; canUp: boolean; canDown: boolean; disabled?: boolean }>()
const emit = defineEmits<{ move: [dir: -1 | 1]; duplicate: []; remove: [] }>()

const { t } = useT()
</script>

<template>
  <div class="block-fields-toolbar" role="toolbar" :aria-label="t('blocks.inspectorActions', { name })">
    <KestrelUiTooltip side="bottom">
      <KestrelUiButton type="button" variant="ghost" size="sm" icon="chevron-up" :disabled="disabled || !canUp" :aria-label="t('blocks.inspectorUp')" @click="emit('move', -1)" />
      <template #content>{{ t('blocks.inspectorUp') }}</template>
    </KestrelUiTooltip>
    <KestrelUiTooltip side="bottom">
      <KestrelUiButton type="button" variant="ghost" size="sm" icon="chevron-down" :disabled="disabled || !canDown" :aria-label="t('blocks.inspectorDown')" @click="emit('move', 1)" />
      <template #content>{{ t('blocks.inspectorDown') }}</template>
    </KestrelUiTooltip>
    <span class="block-fields-toolbar__sep" aria-hidden="true" />
    <KestrelUiTooltip side="bottom">
      <KestrelUiButton type="button" variant="ghost" size="sm" icon="copy" :disabled="disabled" :aria-label="t('blocks.inspectorDuplicate')" @click="emit('duplicate')" />
      <template #content>{{ t('blocks.inspectorDuplicate') }}</template>
    </KestrelUiTooltip>
    <KestrelUiButton type="button" class="block-fields-toolbar__remove" variant="danger" size="sm" icon="trash" :disabled="disabled" @click="emit('remove')">{{ t('blocks.menuRemove') }}</KestrelUiButton>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .block-fields-toolbar {
    display: flex;
    align-items: center;
    gap: var(--k-space-2);
    padding: 0 var(--k-space-6) var(--k-space-6) var(--k-space-10);

    &__sep {
      width: var(--k-line);
      height: 18px;
      margin-inline: var(--k-space-4);
      background: var(--k-border);
    }

    &__remove {
      margin-inline-start: auto;
    }
  }
}
</style>
