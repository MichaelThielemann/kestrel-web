<script setup lang="ts">
import { RAIL_COLLAPSED } from '#kestrel-admin/utils/rail'

defineProps<{ label: string; force?: boolean }>()
const collapsed = inject(RAIL_COLLAPSED, ref(false))
</script>

<template>
  <KestrelUiTooltip side="right" :disabled="!collapsed && !force">
    <slot />
    <template #content
      ><slot name="label">{{ label }}</slot></template
    >
  </KestrelUiTooltip>
</template>
