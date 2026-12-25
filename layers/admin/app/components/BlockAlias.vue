<script setup lang="ts">
import { ref, useId, watch } from 'vue'
import { useT } from '#kestrel-admin/composables/useT'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'

const props = defineProps<{ alias?: string; disabled?: boolean; error?: string }>()
const emit = defineEmits<{ update: [value: string] }>()

const { t } = useT()
const viewOnly = useViewOnly()
const open = ref(!!props.error)
const labelId = useId()

watch(() => props.error, (error) => {
  if (error) open.value = true
})
</script>

<template>
  <div class="block-alias-row">
    <span v-if="!viewOnly" class="block-alias-row__sizer" :data-label="t('blocks.aliasLabel')" aria-hidden="true"><KestrelUiIcon name="chevron-right" :size="14" /></span>
    <KestrelUiDisclosure v-model:open="open" class="block-alias" plain>
      <template #summary>
        <span :id="labelId" class="block-alias__label">{{ t('blocks.aliasLabel') }}</span>
        <span v-if="!viewOnly" class="block-alias__help-room" aria-hidden="true" />
        <span v-if="alias && !open" class="block-alias__value">{{ alias }}</span>
      </template>
      <KestrelUiField :hint="viewOnly ? undefined : t('blocks.aliasHint')" hint-elsewhere :error="error">
        <template #default="f">
          <KestrelUiTextInput
            :model-value="alias ?? ''"
            :disabled="disabled && !viewOnly"
            :readonly="viewOnly"
            maxlength="200"
            v-bind="f"
            :aria-labelledby="labelId"
            @update:model-value="(v) => emit('update', v ?? '')"
          />
        </template>
      </KestrelUiField>
    </KestrelUiDisclosure>
    <span v-if="!viewOnly" class="block-alias-row__help">
      <KestrelUiFieldHelp :name="t('blocks.aliasLabel')">{{ t('blocks.aliasHint') }}</KestrelUiFieldHelp>
    </span>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .block-alias-row {
    display: grid;
    isolation: isolate;
    grid-template-columns: max-content max-content minmax(0, 1fr);
    column-gap: var(--k-space-2);
    min-inline-size: 0;

    > .block-alias {
      grid-area: 1 / 1 / 2 / -1;
    }

    &__sizer {
      grid-area: 1 / 1;
      display: inline-flex;
      gap: var(--k-space-4);
      block-size: 0;
      overflow: hidden;
      margin-inline-start: calc(-1 * var(--k-space-4));
      color: transparent;
      user-select: none;
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
      font-weight: var(--k-weight-semibold);

      &::after {
        content: attr(data-label);
      }
    }

    &__help {
      grid-area: 1 / 2;
      z-index: 1;
      display: inline-flex;
      align-self: start;

      .ui-field-help {
        margin-block: 0;
      }
    }
  }

  .block-alias {
    > .ui-disclosure__toggle {
      max-inline-size: 100%;
      font-weight: var(--k-weight-semibold);
    }

    &[data-plain] > .ui-disclosure__body {
      margin-block-start: var(--k-space-4);
    }

    &__help-room {
      flex: none;
      inline-size: var(--k-h-target-min);
    }

    &__label {
      flex: none;
    }

    &__value {
      min-inline-size: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-weight: var(--k-weight-regular);
      color: var(--k-text-muted);
    }
  }
}
</style>
