<script setup lang="ts">
import { computed, ref, useAttrs } from 'vue'
import UiNumberInputControl from './NumberInputControl.vue'
import UiButton from './Button.vue'
import { useT } from '#kestrel-admin/composables/useT'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    min?: number
    max?: number
    step?: number | 'any'
    placeholder?: string
    disabled?: boolean

    suffix?: string

    slim?: boolean
    stepper?: boolean
    label?: string
  }>(),
  { disabled: false, slim: false, stepper: false },
)

const model = defineModel<number | null>()
const attrs = useAttrs()
const { t } = useT()

const steps = computed(() => props.stepper && !props.slim)
const stepSize = computed(() => (typeof props.step === 'number' && props.step > 0 ? props.step : 1))
const locked = computed(() => props.disabled || attrs.readonly === true || attrs.readonly === '')
const atMin = computed(() => model.value != null && props.min != null && model.value <= props.min)
const atMax = computed(() => model.value != null && props.max != null && model.value >= props.max)

function decimalsOf(value: number): number {
  const fraction = String(value).split('.')[1]
  return fraction ? fraction.length : 0
}

const announced = ref('')

function bump(direction: 1 | -1) {
  if (locked.value || (direction < 0 ? atMin.value : atMax.value)) return
  const size = stepSize.value
  let next = model.value == null ? (props.min ?? 0) : model.value + direction * size
  next = Number(next.toFixed(Math.max(decimalsOf(size), decimalsOf(model.value ?? 0))))
  if (props.min != null) next = Math.max(props.min, next)
  if (props.max != null) next = Math.min(props.max, next)
  model.value = next
  announced.value = String(next)
}

const decreaseName = computed(() => (props.label ? t('numberInput.decreaseNamed', { label: props.label }) : t('numberInput.decrease')))
const increaseName = computed(() => (props.label ? t('numberInput.increaseNamed', { label: props.label }) : t('numberInput.increase')))
</script>

<template>
  <div v-if="steps" class="ui-number-steps">
    <UiNumberInputControl v-model="model" v-bind="{ ...$attrs, min, max, step, placeholder, disabled, suffix, slim }" />
    <UiButton icon="minus" :aria-label="decreaseName" :disabled="locked" :aria-disabled="atMin || undefined" :class="{ 'ui-button--disabled': atMin }" @click="bump(-1)" />
    <UiButton icon="plus" :aria-label="increaseName" :disabled="locked" :aria-disabled="atMax || undefined" :class="{ 'ui-button--disabled': atMax }" @click="bump(1)" />
    <span class="ui-number-steps__live" aria-live="polite">{{ announced }}</span>
  </div>
  <UiNumberInputControl v-else v-model="model" v-bind="{ ...$attrs, min, max, step, placeholder, disabled, suffix, slim }" />
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-number-steps {
    display: flex;
    align-items: center;
    gap: var(--k-space-6);

    > :first-child {
      flex: 1 1 auto;
      min-inline-size: 0;
    }
    &__live { @include mixins.sr-only; }
  }
}
</style>
