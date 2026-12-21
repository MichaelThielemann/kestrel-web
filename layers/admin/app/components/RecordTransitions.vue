<script setup lang="ts">
import type { MenuItem } from './ui/Menu.vue'
import { layoutTransitions, type TransitionView } from '../utils/workflow-transitions'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  views: readonly TransitionView[]
  live?: string
  busy: boolean
  running?: string | null
}>()
const emit = defineEmits<{ run: [name: string]; schedule: [name: string] }>()

const { t } = useT()
const layout = computed(() => layoutTransitions(props.views, props.live))
const reasonId = useId()

const moreItems = computed<MenuItem[]>(() => [
  ...layout.value.more.map((view) => ({ label: view.label, value: `run:${view.transition.name}`, disabled: props.busy || !view.available })),
  ...layout.value.schedulable.map((view, index) => ({ label: t('workflow.scheduleItem', { action: view.label }), value: `schedule:${view.transition.name}`, disabled: props.busy, separatorBefore: index === 0 && layout.value.more.length > 0 })),
])
function choose(value: string): void {
  if (value.startsWith('run:')) emit('run', value.slice('run:'.length))
  else if (value.startsWith('schedule:')) emit('schedule', value.slice('schedule:'.length))
}
const mainIcon = computed(() => (layout.value.main?.transition.to === props.live ? 'upload' : layout.value.main?.transition.from.includes(props.live ?? '') ? 'undo' : 'chevron-right'))
const mainPrimary = computed(() => layout.value.main?.transition.to === props.live)
</script>

<template>
  <div class="record-transitions">
    <template v-if="layout.main">
      <KestrelUiDisabledHint :reason="layout.main.available ? undefined : layout.main.reason">
        <KestrelUiButton
          type="button"
          :variant="mainPrimary ? 'primary' : 'secondary'"
          size="sm"
          :icon="mainIcon"
          :loading="running === layout.main.transition.name"
          :disabled="busy || !layout.main.available"
          :aria-describedby="layout.main.available ? undefined : reasonId"
          @click="emit('run', layout.main.transition.name)"
        >{{ layout.main.label }}</KestrelUiButton>
      </KestrelUiDisabledHint>
      <span v-if="!layout.main.available" :id="reasonId" class="record-transitions__hint">{{ layout.main.reason }}</span>
    </template>
    <KestrelUiActionMenu v-if="moreItems.length" :items="moreItems" :label="t('workflow.stepsMenu')" @select="choose">
      <template #trigger>
        <KestrelUiButton type="button" variant="secondary" size="sm" icon="more-horizontal" :disabled="busy" :aria-label="t('workflow.stepsMenu')" />
      </template>
    </KestrelUiActionMenu>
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
