<script setup lang="ts" generic="P extends NoticePlace">
import { onUnmounted, ref, watch } from 'vue'
import type { NoticePlace } from '../utils/notice-place'

const props = defineProps<{
  places: readonly P[]
  lead: string
  fix?: string
  cleared: string
  open: number
}>()
const emit = defineEmits<{ jump: [place: P] }>()

const settled = ref(false)
let settledTimer: ReturnType<typeof setTimeout> | null = null
const stopWatch = watch(() => props.open, (now, before) => {
  if (settledTimer !== null) clearTimeout(settledTimer)
  settledTimer = null
  settled.value = before > 0 && now === 0
  if (settled.value) settledTimer = setTimeout(() => { settled.value = false }, 6000)
})
onUnmounted(() => {
  stopWatch()
  if (settledTimer !== null) clearTimeout(settledTimer)
})
</script>

<template>
  <div class="editor__limits" role="status" aria-live="polite">
    <KestrelUiAlert v-if="places.length" variant="warning" live="off" class="editor__limits-alert">
      <p class="editor__limits-lead">{{ lead }}</p>
      <ul class="editor__limits-places">
        <li v-for="place in places" :key="place.key">
          <KestrelUiPlaceLink @go="emit('jump', place)">{{ place.where }}</KestrelUiPlaceLink>
        </li>
      </ul>
      <KestrelUiFixLine v-if="fix" :fix="fix" class="editor__limits-fix" />
    </KestrelUiAlert>
    <span v-if="settled" class="editor__limits-cleared">{{ cleared }}</span>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;
@use '../assets/scss/mixins' as mixins;

#{$root} {
  .editor__limits-lead {
    margin: 0;
  }
  .editor__limits-places {
    display: flex;
    flex-wrap: wrap;
    gap: var(--k-space-4) var(--k-space-8);
    margin: var(--k-space-4) 0 0;
    padding: 0;
    list-style: none;
  }
  .editor__limits-fix {
    margin-block-start: var(--k-space-4);
  }
  .editor__limits-cleared {
    @include mixins.sr-only;
  }
}
</style>
