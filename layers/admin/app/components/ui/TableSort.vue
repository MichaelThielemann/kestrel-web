<script setup lang="ts">
import { computed } from 'vue'
import { sortDirection } from '../../utils/list-query'
import UiIcon from './Icon.vue'

const props = defineProps<{ field: string; sort: string }>()
const emit = defineEmits<{ sort: [field: string] }>()

const direction = computed(() => sortDirection(props.sort, props.field))
</script>

<template>
  <button type="button" class="ui-table-sort" @click="emit('sort', field)">
    <span><slot /></span>
    <UiIcon
      v-if="direction"
      :name="direction === 'asc' ? 'chevron-up' : 'chevron-down'"
      :size="12"
      class="ui-table-sort__icon"
      aria-hidden="true"
    />
  </button>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-table-sort {
    @include mixins.focus-ring;
    display: inline-flex;
    align-items: center;
    gap: var(--k-space-4);
    min-block-size: var(--k-h-target-min);
    margin-block: calc(-1 * var(--k-space-4));
    background: none;
    border: 0;
    border-radius: var(--k-radius-sm);
    padding: 0;
    font: inherit;
    font-weight: inherit;
    color: inherit;
    cursor: pointer;

    @include mixins.hover {
      color: var(--k-text);
    }
  }
}
</style>
