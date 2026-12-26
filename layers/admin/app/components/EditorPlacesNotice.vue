<script setup lang="ts" generic="P extends NoticePlace">
import { computed, onUnmounted, ref, watch } from 'vue'
import type { NoticePlace } from '../utils/notice-place'
import type { ListedPlace } from '../utils/place-parts'

const props = defineProps<{
  places: readonly P[]
  lead: string
  fix?: string
  cleared: string
  open: number
}>()
const emit = defineEmits<{ jump: [place: P] }>()

const listed = computed(() => props.places.map(({ key, where }): ListedPlace => ({ key, name: where, leads: true })))
function go(at: number) {
  const place = props.places[at]
  if (place) emit('jump', place)
}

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
      <KestrelUiPlaceList :places="listed" class="editor__limits-places" @go="go" />
      <KestrelUiFixLine v-if="fix" :fix="fix" />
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
  .editor__limits-cleared {
    @include mixins.sr-only;
  }
}
</style>
