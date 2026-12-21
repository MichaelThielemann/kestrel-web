<script setup lang="ts">
import { onUnmounted, ref, watch } from 'vue'
import type { LimitPlace } from '../composables/useEditFormValidation'
import { pluralRule } from '../utils/validation-text'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  places: readonly LimitPlace[]
  blocked: boolean
}>()
const emit = defineEmits<{ jump: [place: LimitPlace] }>()

const { t, lang } = useT()

const shown = computed(() => (props.blocked ? props.places.filter((place) => place.blocking) : props.places))
const lead = computed(() => t(`editor.limit.${props.blocked ? 'blocked' : 'saveable'}_${pluralRule(lang.value, shown.value.length)}`, { count: shown.value.length }))

const cleared = ref(false)
let clearedTimer: ReturnType<typeof setTimeout> | null = null
const stopWatch = watch(() => props.places.length, (now, before) => {
  if (clearedTimer !== null) clearTimeout(clearedTimer)
  clearedTimer = null
  cleared.value = before > 0 && now === 0
  if (cleared.value) clearedTimer = setTimeout(() => { cleared.value = false }, 6000)
})
onUnmounted(() => {
  stopWatch()
  if (clearedTimer !== null) clearTimeout(clearedTimer)
})
</script>

<template>
  <div class="editor__limits" role="status" aria-live="polite">
    <KestrelUiAlert v-if="shown.length" variant="warning" live="off" class="editor__limits-alert">
      <p class="editor__limits-lead">{{ lead }}</p>
      <ul class="editor__limits-places">
        <li v-for="place in shown" :key="place.key">
          <KestrelUiButton type="button" variant="ghost" size="sm" icon="chevron-right" @click="emit('jump', place)">{{ place.where }}</KestrelUiButton>
        </li>
      </ul>
    </KestrelUiAlert>
    <span v-if="cleared" class="editor__limits-cleared">{{ t('editor.limit.cleared') }}</span>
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
  .editor__limits-cleared {
    @include mixins.sr-only;
  }
}
</style>
