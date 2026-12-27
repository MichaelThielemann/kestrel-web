<script setup lang="ts">
import { computed } from 'vue'
import UiIcon from '../ui/Icon.vue'
import type { IconName } from '../../utils/icons'
import UiTooltip from '../ui/Tooltip.vue'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ name: string; href?: string; to?: string; newTab?: boolean; icon: IconName }>()
const { t } = useT()
const text = computed(() => t(props.newTab ? 'field.link.openNewTab' : 'field.link.open', { name: props.name }))
</script>

<template>
  <UiTooltip>
    <NuxtLink v-if="to" :to="to" class="ui-link__open" :aria-label="text">
      <UiIcon :name="icon" :size="16" />
    </NuxtLink>
    <a
      v-else
      :href="href"
      class="ui-link__open"
      :target="newTab ? '_blank' : undefined"
      rel="noopener noreferrer"
      :aria-label="text"
    >
      <UiIcon :name="icon" :size="16" />
    </a>
    <template #content>{{ text }}</template>
  </UiTooltip>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-link__open {
    @include mixins.control-icon;
    min-block-size: var(--k-h-target-min);
    min-inline-size: var(--k-h-target-min);
  }
}
</style>
