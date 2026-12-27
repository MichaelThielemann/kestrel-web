<script setup lang="ts">
import { layoutTransitions, transitionIcon, type TransitionView } from '../utils/workflow-transitions'

const props = defineProps<{
  views: readonly TransitionView[]
  live?: string
  busy: boolean
  running?: string | null
}>()
const emit = defineEmits<{ run: [name: string] }>()

const layout = computed(() => layoutTransitions(props.views, props.live))
const reasonId = useId()

const mainIcon = computed(() =>
  layout.value.main === undefined ? undefined : transitionIcon(layout.value.main.transition, props.live),
)
const mainPrimary = computed(
  () => layout.value.main !== undefined && !layout.value.main.transition.from.includes(props.live ?? ''),
)
const publishes = computed(() => mainPrimary.value && layout.value.main?.transition.to === props.live)
</script>

<template>
  <div class="record-transitions">
    <template v-if="layout.main">
      <KestrelUiDisabledHint :reason="layout.main.available ? undefined : layout.main.reason">
        <KestrelUiButton
          type="button"
          :variant="mainPrimary ? 'primary' : 'secondary'"
          size="md"
          :icon="publishes ? undefined : mainIcon"
          :loading="running === layout.main.transition.name"
          :disabled="busy || !layout.main.available"
          :aria-describedby="layout.main.available ? undefined : reasonId"
          @click="emit('run', layout.main.transition.name)"
          >{{ layout.main.label }}</KestrelUiButton
        >
      </KestrelUiDisabledHint>
      <span v-if="!layout.main.available" :id="reasonId" class="record-transitions__hint">{{
        layout.main.reason
      }}</span>
    </template>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .record-transitions {
    display: flex;
    align-items: center;
    gap: var(--k-space-6) var(--k-space-8);

    &__hint {
      @include mixins.sr-only;
    }
  }
}
</style>
