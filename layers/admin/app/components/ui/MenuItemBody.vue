<script setup lang="ts">
import UiIcon from './Icon.vue'
import type { MenuItem } from './Menu.vue'

defineProps<{ item: MenuItem; selection?: 'single' | 'multiple' }>()
</script>

<template>
  <span v-if="selection === 'multiple'" class="ui-menu__box" aria-hidden="true"><UiIcon v-if="item.checked" name="check" :size="12" /></span>
  <span class="ui-menu__label">{{ item.label }}</span>
  <span v-if="selection === 'single'" class="ui-menu__tick" aria-hidden="true"><UiIcon v-if="item.checked" name="check" :size="16" /></span>
</template>
