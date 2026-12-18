<script setup lang="ts">
import { RAIL_COLLAPSED } from '#kestrel-admin/utils/rail'

defineProps<{ label: string; force?: boolean }>()
const collapsed = inject(RAIL_COLLAPSED, ref(false))
</script>

<template>
  <KestrelUiTooltip side="right" :disabled="!collapsed && !force">
    <slot />
    <template #content>{{ label }}</template>
  </KestrelUiTooltip>
</template>
