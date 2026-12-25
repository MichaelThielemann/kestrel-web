<script setup lang="ts">
import { computed } from 'vue'
import type { BulkAction } from '#kestrel-admin/utils/bulk-actions'

defineOptions({ inheritAttrs: false })
const props = defineProps<{ action: BulkAction; side: 'top' | 'bottom'; busy?: boolean; short?: boolean; bare?: boolean; cut?: boolean }>()
const emit = defineEmits<{ run: [event: MouseEvent] }>()

const shortened = computed(() => (props.short && props.action.progress === undefined ? props.action.short : undefined))
</script>

<template>
  <KestrelUiTooltip :side="side" :disabled="!action.shortcut && !cut && !shortened">
    <KestrelUiButton
      type="button"
      size="sm"
      :variant="action.danger ? 'danger' : 'secondary'"
      :icon="action.icon"
      :class="[$attrs.class, { 'ui-bulkbar__over': action.loading && action.progress === undefined && (!action.icon || bare) }]"
      :data-bulk-key="action.key"
      :disabled="(busy && !action.loading) || action.disabled"
      :loading="action.loading"
      :aria-keyshortcuts="action.shortcut?.keys"
      :aria-label="shortened?.name"
      :data-test="action.test"
      @click="emit('run', $event)"
    >{{ action.progress ?? shortened?.label ?? action.label }}</KestrelUiButton>
    <template #content><span class="ui-bulkbar__tip"><span v-if="cut || shortened">{{ action.label }}</span> <KestrelUiKbd v-if="action.shortcut">{{ action.shortcut.label }}</KestrelUiKbd></span></template>
  </KestrelUiTooltip>
</template>

<style lang="scss" scoped>
.ui-bulkbar__tip {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--k-space-6);
}
</style>
