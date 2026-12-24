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
  <KestrelUiDisclosure v-model:open="open" class="block-alias" plain>
    <template #summary>
      <span :id="labelId" class="block-alias__label">{{ t('blocks.aliasLabel') }}</span>
      <span v-if="alias && !open" class="block-alias__value">{{ alias }}</span>
    </template>
    <KestrelUiField :hint="viewOnly ? undefined : t('blocks.aliasHint')" :error="error">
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
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .block-alias {
    > .ui-disclosure__toggle {
      max-inline-size: 100%;
    }

    > .ui-disclosure__body {
      margin-block-start: var(--k-space-4);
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
