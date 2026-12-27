<script setup lang="ts" generic="P extends NoticePlace">
import { computed, onUnmounted, ref, useTemplateRef, watch } from 'vue'
import { useMoreBelow } from '../composables/useMoreBelow'
import type { NoticePlace } from '../utils/notice-place'
import type { ListedPlace } from '../utils/place-parts'

const props = defineProps<{
  places: readonly P[]
  lead: string
  fix?: string
  cleared: string
  open: number
  blocking?: boolean
  stacked?: boolean
}>()
const emit = defineEmits<{ jump: [place: P] }>()

const listed = computed(() =>
  props.places.map(({ key, where, text, unreachable }): ListedPlace => ({
    key,
    name: where,
    leads: !unreachable,
    text,
  })),
)
function go(at: number) {
  const place = props.places[at]
  if (place) emit('jump', place)
}

const above = ref(false)
const more = useMoreBelow(useTemplateRef<HTMLElement>('scroller'), above)

const settled = ref(false)
let settledTimer: ReturnType<typeof setTimeout> | null = null
const stopWatch = watch(
  () => props.open,
  (now, before) => {
    if (settledTimer !== null) clearTimeout(settledTimer)
    settledTimer = null
    settled.value = before > 0 && now === 0
    if (settled.value)
      settledTimer = setTimeout(() => {
        settled.value = false
      }, 6000)
  },
)
onUnmounted(() => {
  stopWatch()
  if (settledTimer !== null) clearTimeout(settledTimer)
})
</script>

<template>
  <div
    class="editor__limits"
    :class="{ 'editor__limits--blocking': blocking, 'editor__limits--quiet': !places.length }"
    role="status"
    aria-live="polite"
  >
    <KestrelUiAlert v-if="places.length" variant="warning" live="off" class="editor__limits-alert">
      <p class="editor__limits-lead">{{ lead }}</p>
      <div ref="scroller" class="editor__limits-places" :data-above="above || undefined" :data-more="more || undefined">
        <KestrelUiPlaceList :places="listed" :stacked="stacked" @go="go" />
      </div>
      <KestrelUiFixLine v-if="fix" :fix="fix" />
    </KestrelUiAlert>
    <span v-if="settled" class="editor__limits-cleared">{{ cleared }}</span>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;
@use '../assets/scss/mixins' as mixins;
@use '../assets/scss/scroll-fade' as fade;

#{$root} {
  .editor__limits-lead {
    margin: 0;
  }
  .editor__limits-places {
    @include fade.scroll-fade($end: var(--k-space-2), $surface: var(--k-warning-tint));
    @include fade.scroll-fade-above($start: var(--k-space-2), $surface: var(--k-warning-tint));
    max-block-size: 6.5rem;
    margin-inline: calc(-1 * var(--k-space-4));
    padding: var(--k-space-2) var(--k-space-4);
    overflow-y: auto;

    @media (min-width: 40.0625rem) and (min-height: 30.0625rem) {
      max-block-size: 11rem;
    }

    + .fix-line {
      margin-block-start: var(--k-space-4);
    }
  }
  .editor__limits-cleared {
    @include mixins.sr-only;
  }
}
</style>
