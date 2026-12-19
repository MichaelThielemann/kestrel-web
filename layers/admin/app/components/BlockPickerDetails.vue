<script setup lang="ts">
import { computed } from 'vue'
import { fieldTypeLabel } from '../utils/field-type-label'
import type { SerializedBlock } from '#kestrel-admin/types/kestrel'
import { blockDetails } from '../utils/block-details'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ type: SerializedBlock; lang: string }>()

const { t } = useT()

const details = computed(() => blockDetails(props.type, props.lang))

function sizeLabel(size: { width: number; height?: number }): string {
  return size.height !== undefined ? `${size.width}×${size.height}` : `${size.width}px`
}
</script>

<template>
  <div class="block-picker-details">
    <p v-if="details.description" class="block-picker-details__desc">{{ details.description }}</p>

    <section class="block-picker-details__section">
      <h3 class="block-picker-details__heading">{{ t('blocks.pickerDetailsSlots') }}</h3>
      <p v-if="!details.slots.length" class="block-picker-details__empty">{{ t('blocks.pickerDetailsNoSlots') }}</p>
      <ul v-else class="block-picker-details__slots">
        <li v-for="slot in details.slots" :key="slot">{{ details.slotLabels[slot] ?? t('blocks.slotDefault') }}</li>
      </ul>
    </section>

    <section v-if="details.fields.length" class="block-picker-details__section">
      <h3 class="block-picker-details__heading">{{ t('blocks.pickerDetailsFields') }}</h3>
      <KestrelUiTable :sticky="false" plain>
        <template #head>
          <th scope="col">{{ t('blocks.pickerDetailsFieldName') }}</th>
          <th scope="col">{{ t('blocks.pickerDetailsFieldType') }}</th>
          <th scope="col">{{ t('blocks.pickerDetailsFieldRequired') }}</th>
        </template>
        <template #body>
          <tr v-for="field in details.fields" :key="field.key">
            <td>{{ field.label }}</td>
            <td>{{ fieldTypeLabel(field.type, t) }}</td>
            <td>{{ field.required ? t('blocks.pickerDetailsFieldRequired') : '' }}</td>
          </tr>
        </template>
      </KestrelUiTable>
    </section>

    <section v-if="details.imageSizes.length" class="block-picker-details__section">
      <h3 class="block-picker-details__heading">{{ t('blocks.pickerDetailsImageSizes') }}</h3>
      <ul class="block-picker-details__slots">
        <li v-for="size in details.imageSizes" :key="size.name">{{ sizeLabel(size) }}</li>
      </ul>
    </section>

  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .block-picker-details {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-8);
    max-block-size: calc(var(--reka-popover-content-available-height, 100vh) - 2 * var(--k-space-8));
    overflow-y: auto;
    padding-block-end: var(--k-space-8);
    background:
      linear-gradient(var(--k-bg-surface) 0 0) bottom / 100% var(--k-space-16) no-repeat local,
      linear-gradient(to top, var(--k-border-strong), transparent) bottom / 100% var(--k-space-16) no-repeat scroll;
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);
  }
  .block-picker-details td:not(:first-child),
  .block-picker-details th:not(:first-child) {
    white-space: nowrap;
  }
  .block-picker-details__desc {
    color: var(--k-text);
  }
  .block-picker-details__section {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-4);
  }
  .block-picker-details__heading {
    margin: 0;
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);
    font-weight: var(--k-weight-medium);
    text-transform: uppercase;
    letter-spacing: 0.03em;
    color: var(--k-text-secondary);
  }
  .block-picker-details__empty {
    color: var(--k-text-secondary);
  }
  .block-picker-details__slots {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: var(--k-space-4);
  }
}
</style>
