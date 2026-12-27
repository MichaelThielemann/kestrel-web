<script setup lang="ts">
import { computed } from 'vue'
import type { ListedPlace } from '../../utils/place-parts'

const props = defineProps<{ places: readonly ListedPlace[]; stacked?: boolean }>()
const emit = defineEmits<{ go: [at: number] }>()

const namesAlone = computed(
  () => !props.stacked && !props.places.some((place) => place.name !== undefined && place.text),
)
</script>

<template>
  <ul class="ui-place-list" :class="{ 'ui-place-list--names': namesAlone }">
    <li v-for="(place, at) in places" :key="place.key ?? at" class="ui-place-list__item">
      <KestrelUiPlaceLink v-if="place.leads || place.href !== undefined" :href="place.href" @go="emit('go', at)">{{
        place.name
      }}</KestrelUiPlaceLink><template v-else>{{ place.name }}</template
      >{{ place.text }}
    </li>
  </ul>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-place-list {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-4) var(--k-space-8);
    margin: var(--k-space-4) 0 0;
    padding: 0;
    list-style: none;

    &--names {
      flex-flow: row wrap;
    }

    + .fix-line {
      margin-block-start: var(--k-space-4);
    }
  }
}
</style>
