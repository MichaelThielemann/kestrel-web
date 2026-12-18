<script setup lang="ts">
import { computed, useId } from 'vue'
import UiIcon from './Icon.vue'
import { noticeIcon } from '../../utils/notice-icon'
import { useFieldA11y } from '../../utils/useFieldA11y'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'

const props = defineProps<{
  label?: string
  hint?: string
  error?: string | null
  warning?: string | null
  required?: boolean
  id?: string
}>()

const { hintId, errId, describedby, ariaInvalid, ariaRequired } = useFieldA11y(props)
const viewOnly = useViewOnly()
const showRequired = computed(() => !!props.required && !viewOnly.value)

const warnId = useId()
const showWarning = computed(() => !!props.warning && !props.error)
const describedbyAll = computed(() => [describedby.value, showWarning.value ? warnId : undefined].filter(Boolean).join(' ') || undefined)

const slotProps = computed(() => ({
  'aria-invalid': ariaInvalid.value,
  'aria-describedby': describedbyAll.value,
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
    <p v-if="error" :id="errId" class="ui-fieldset__error" role="alert"><UiIcon :name="noticeIcon.error" :size="14" />{{ error }}</p>
    <p v-else-if="showWarning" :id="warnId" class="ui-fieldset__warning"><UiIcon :name="noticeIcon.warning" :size="14" />{{ warning }}</p>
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
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
      font-weight: var(--k-weight-semibold);
    }
    &__required {
      color: var(--k-danger-text);
      margin-inline-start: var(--k-space-4);
    }
    &__hint {
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
      color: var(--k-text-secondary);
    }
    &__error,
    &__warning {
      display: flex;
      align-items: flex-start;
      gap: var(--k-space-4);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);

      > svg {
        flex: none;
      }
    }
    &__error {
      color: var(--k-danger-text);
    }
    &__warning {
      color: var(--k-warning-text);
    }
  }
}
</style>
