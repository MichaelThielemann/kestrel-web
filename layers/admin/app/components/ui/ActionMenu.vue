<script setup lang="ts">
import { ref } from 'vue'
import { DropdownMenuRoot, DropdownMenuTrigger, DropdownMenuPortal, DropdownMenuContent, DropdownMenuItem } from 'reka-ui'
import type { MenuItem } from './Menu.vue'
import { useAdminPortal } from '#kestrel-admin/composables/useAdminPortal'

defineProps<{ items: MenuItem[]; label: string; disabled?: boolean; busy?: boolean; triggerClass?: string; triggerTabindex?: number }>()
const emit = defineEmits<{ select: [string] }>()
const { target: portalTarget } = useAdminPortal()
const open = ref(false)
</script>

<template>
  <DropdownMenuRoot v-model:open="open">
    <DropdownMenuTrigger as-child>
      <button type="button" :class="triggerClass" :disabled="disabled" :aria-busy="busy || undefined" :aria-label="label" :tabindex="open ? -1 : triggerTabindex">
        <slot />
      </button>
    </DropdownMenuTrigger>
    <DropdownMenuPortal :to="portalTarget">
      <DropdownMenuContent class="ui-menu" align="end" :side-offset="4" :collision-padding="8">
        <DropdownMenuItem
          v-for="it in items"
          :key="it.value"
          :disabled="it.disabled"
          class="ui-menu__item"
          :class="{ 'ui-menu__item--danger': it.danger }"
          @select="emit('select', it.value)"
        >{{ it.label }}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>
