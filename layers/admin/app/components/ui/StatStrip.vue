<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from 'vue'
import { useEvenColumns } from '#kestrel-admin/composables/useEvenColumns'

const props = defineProps<{ label?: string; busy?: boolean; busyLabel?: string; doneLabel?: string }>()
const wasBusy = ref(props.busy === true)
watch(
  () => props.busy,
  (busy) => {
    if (busy) wasBusy.value = true
  },
)
const list = useTemplateRef<HTMLElement>('list')
const columns = useEvenColumns(list, '9rem')
const status = computed(() => (props.busy ? props.busyLabel : wasBusy.value ? props.doneLabel : '') ?? '')
</script>

<template>
  <div class="ui-stat-strip">
    <p class="ui-stat-strip__busy" role="status">{{ status }}</p>
    <ul
      ref="list"
      class="ui-stat-strip__list"
      :style="columns ? { '--ui-stat-columns': columns } : undefined"
      :aria-label="label"
      :aria-busy="busy ? 'true' : undefined"
    >
      <slot />
    </ul>
  </div>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-stat-strip {
    flex: 0 0 auto;
    overflow: hidden;
    background: var(--k-bg-surface);

    &__busy {
      @include mixins.sr-only;
    }

    &__list {
      display: flex;
      flex-wrap: wrap;
      margin: 0 -1px 0 0;
      padding: 0;
      list-style: none;
    }
  }
}
</style>
