<script setup lang="ts">
import { computed } from 'vue'
import { useFieldA11y } from '../../utils/useFieldA11y'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'

const props = defineProps<{
  label?: string
  hint?: string
  error?: string | null
  required?: boolean
  id?: string
}>()

const { hintId, errId, describedby, ariaInvalid, ariaRequired } = useFieldA11y(props)
const viewOnly = useViewOnly()
const showRequired = computed(() => !!props.required && !viewOnly.value)

const slotProps = computed(() => ({
  'aria-invalid': ariaInvalid.value,
  'aria-describedby': describedby.value,
  'aria-required': viewOnly.value ? undefined : ariaRequired.value,
  required: showRequired.value,
}))
</script>

<template>
  <fieldset class="ui-fieldset" :data-invalid="error ? 'true' : undefined">
    <legend v-if="label" class="ui-fieldset__legend">
      {{ label }}<span v-if="showRequired" class="ui-fieldset__required" aria-hidden="true">*</span>
    </legend>
    <slot v-bind="slotProps" />
    <p v-if="hint" :id="hintId" class="ui-fieldset__hint">{{ hint }}</p>
    <p v-if="error" :id="errId" class="ui-fieldset__error" role="alert">{{ error }}</p>
  </fieldset>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-fieldset {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-4);
    min-inline-size: 0;
    margin: 0;
    padding: 0;
    border: 0;

    &__legend {
      padding: 0;
      margin-block-end: var(--k-space-4);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      font-weight: var(--k-weight-medium);
    }
    &__required {
      color: var(--k-danger-text);
      margin-inline-start: var(--k-space-4);
    }
    &__hint {
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      color: var(--k-text-secondary);
    }
    &__error {
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      color: var(--k-danger-text);
    }
  }
}
</style>
