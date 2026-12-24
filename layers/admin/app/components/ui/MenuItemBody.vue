<script setup lang="ts">
import UiIcon from './Icon.vue'
import type { MenuItem } from './Menu.vue'

defineProps<{ item: MenuItem; selection?: 'single' | 'multiple' | 'toggle' }>()
</script>

<template>
  <span v-if="selection === 'multiple'" class="ui-menu__box" aria-hidden="true"><UiIcon v-if="item.checked" name="check" :size="12" /></span>
  <UiIcon v-if="item.icon" :name="item.icon" :size="16" />
  <span class="ui-menu__label">{{ item.label }}<span v-if="item.hint" class="ui-menu__hint">{{ item.hint }}</span></span>
  <span v-if="selection === 'single' || selection === 'toggle'" class="ui-menu__tick" aria-hidden="true"><UiIcon v-if="item.checked" name="check" :size="16" /></span>
</template>
