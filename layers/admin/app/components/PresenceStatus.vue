<script setup lang="ts">
import { presenceText } from '../utils/presence-text'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ names: readonly string[] }>()

const { t, lang } = useT()
const text = computed(() => presenceText(t, lang.value, props.names))
const list = computed(() => (props.names.length === 0 ? '' : new Intl.ListFormat(lang.value, { style: 'short', type: 'unit' }).format(props.names)))
const descriptionId = useId()
const box = ref<HTMLElement | null>(null)
const probe = ref<HTMLElement | null>(null)
const compact = ref(false)
let observer: ResizeObserver | null = null
let stopWatch: (() => void) | null = null

function measure(): void {
  compact.value = box.value !== null && probe.value !== null && box.value.clientWidth < probe.value.offsetWidth
}

onMounted(() => {
  if (typeof ResizeObserver !== 'undefined') observer = new ResizeObserver(measure)
  stopWatch = watch([box, () => props.names[0]], ([el], [previous]) => {
    if (previous && previous !== el) observer?.unobserve(previous)
    if (el) observer?.observe(el)
    measure()
  }, { immediate: true, flush: 'post' })
})

onUnmounted(() => {
  stopWatch?.()
  stopWatch = null
  observer?.disconnect()
  observer = null
})
</script>

<template>
  <KestrelUiLiveStatus :message="text" />
  <KestrelUiTooltip v-if="text" side="bottom" touch>
    <KestrelUiButton variant="bare" class="presence-status" :aria-describedby="descriptionId">
      <KestrelUiIcon name="users" :size="14" class="presence-status__icon" />
      <span ref="box" class="presence-status__text">
        <span class="presence-status__line" :class="{ 'presence-status__line--hidden': compact }" :aria-hidden="compact ? 'true' : undefined">{{ list }}</span>
        <span v-if="compact" class="presence-status__count">{{ names.length }}</span>
        <span ref="probe" class="presence-status__probe" aria-hidden="true">{{ names[0] }}</span>
      </span>
    </KestrelUiButton>
    <template #content>{{ text }}</template>
  </KestrelUiTooltip>
  <span v-if="text" :id="descriptionId" class="presence-status__description">{{ text }}</span>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .presence-status {
    display: inline-flex;
    flex: 0 100000 auto;
    align-items: center;
    gap: var(--k-space-6);
    min-width: calc(14px + var(--k-space-6) + 2 * var(--k-space-4) + 2.5ch);
    max-width: 28ch;
    padding: 0 var(--k-space-4);
    border: 0;
    border-radius: var(--k-radius-sm);
    background: none;
    color: var(--k-text);
    font: inherit;
    cursor: default;
    @include mixins.focus-ring;

    &__icon {
      flex: none;
      color: var(--k-text-secondary);
    }

    &__text {
      position: relative;
      display: grid;
      grid-template-columns: minmax(0, max-content);
      min-width: 0;
    }

    &__line,
    &__count {
      grid-area: 1 / 1;
    }

    &__line--hidden {
      opacity: 0;
    }

    &__count {
      font-size: var(--k-text-sm);
      font-weight: var(--k-weight-medium);
      line-height: var(--k-leading-sm);
      font-variant-numeric: tabular-nums;
    }

    &__probe {
      position: absolute;
      opacity: 0;
      font-size: var(--k-text-sm);
      font-weight: var(--k-weight-medium);
      line-height: var(--k-leading-sm);
      white-space: nowrap;
      pointer-events: none;
    }

    &__description {
      @include mixins.sr-only;
    }

    &__line {
      overflow: hidden;
      font-size: var(--k-text-sm);
      font-weight: var(--k-weight-medium);
      line-height: var(--k-leading-sm);
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }
}
</style>
