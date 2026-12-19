<script setup lang="ts">
import { computed } from 'vue'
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

const { fieldId, hintId, errId, describedby, ariaInvalid } = useFieldA11y(props)
const viewOnly = useViewOnly()
const showRequired = computed(() => !!props.required && !viewOnly.value)

const warnId = computed(() => `${fieldId.value}-warning`)
const showWarning = computed(() => !!props.warning && !props.error)
const describedbyAll = computed(() => [describedby.value, showWarning.value ? warnId.value : undefined].filter(Boolean).join(' ') || undefined)

const slotProps = computed(() => ({
  'id': fieldId.value,
  'aria-invalid': ariaInvalid.value,
  'aria-describedby': describedbyAll.value,
  'required': showRequired.value,
  ...(showWarning.value ? { class: 'is-warning' } : {}),
}))
</script>

<template>
  <div class="ui-field" :data-invalid="error ? 'true' : undefined">
    <div v-if="label && $slots.aside" class="ui-field__head">
      <label :for="fieldId" class="ui-field__label">
        {{ label }}<span v-if="showRequired" class="ui-field__required" aria-hidden="true">*</span>
      </label>
      <span class="ui-field__aside"><slot name="aside" /></span>
    </div>
    <label v-else-if="label" :for="fieldId" class="ui-field__label">
      {{ label }}<span v-if="showRequired" class="ui-field__required" aria-hidden="true">*</span>
    </label>
    <slot v-bind="slotProps" />
    <p v-if="hint" :id="hintId" class="ui-field__hint">{{ hint }}</p>
    <p v-if="error" :id="errId" class="ui-field__error" role="alert"><UiIcon :name="noticeIcon.error" :size="14" />{{ error }}</p>
    <p v-else-if="showWarning" :id="warnId" class="ui-field__warning"><UiIcon :name="noticeIcon.warning" :size="14" />{{ warning }}</p>
  </div>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-field {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-4);

    &__label {
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
      font-weight: var(--k-weight-semibold);
    }
    &__head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: var(--k-space-8);
    }
    &__aside {
      color: var(--k-text-secondary);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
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
