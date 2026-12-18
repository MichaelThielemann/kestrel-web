<script setup lang="ts">
import { computed } from 'vue'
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
            <td>{{ field.type }}</td>
            <td>{{ field.required ? t('blocks.pickerDetailsFieldRequired') : '' }}</td>
          </tr>
        </template>
      </KestrelUiTable>
    </section>

    <section v-if="details.imageSizes.length" class="block-picker-details__section">
      <h3 class="block-picker-details__heading">{{ t('blocks.pickerDetailsImageSizes') }}</h3>
      <ul class="block-picker-details__slots">
        <li v-for="size in details.imageSizes" :key="size.name">{{ size.name }} ({{ sizeLabel(size) }})</li>
      </ul>
    </section>

    <p v-if="details.source" class="block-picker-details__source">{{ t('blocks.pickerDetailsSource', { path: details.source }) }}</p>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .block-picker-details {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-8);
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);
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
  .block-picker-details__source {
    margin: 0;
    padding-top: var(--k-space-6);
    border-top: 1px solid var(--k-border);
    color: var(--k-text-secondary);
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);
    word-break: break-all;
  }
}
</style>
