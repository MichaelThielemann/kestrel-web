<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { fieldTypeLabel } from '../utils/field-type-label'
import { humanizeFieldName } from '../utils/humanize'
import { resolveLocalized } from '../utils/localized'
import type { SerializedBlock } from '#kestrel-admin/types/kestrel'
import { blockDetails } from '../utils/block-details'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ type: SerializedBlock; lang: string }>()

const { t } = useT()

const details = computed(() => blockDetails(props.type, props.lang))

const blockLabel = computed(() => resolveLocalized(props.type.label, props.lang) ?? humanizeFieldName(props.type.name))

const root = ref<HTMLElement | null>(null)
const content = ref<HTMLElement | null>(null)
const moreBelow = ref(false)
let observer: ResizeObserver | null = null

function measure(): void {
  const el = root.value
  moreBelow.value = !!el && el.scrollHeight - el.clientHeight - el.scrollTop > 1
}

onMounted(() => {
  measure()
  if (!root.value || typeof ResizeObserver === 'undefined') return
  observer = new ResizeObserver(measure)
  observer.observe(root.value)
  if (content.value) observer.observe(content.value)
})
onUnmounted(() => {
  observer?.disconnect()
  observer = null
})

function sizeLabel(size: { width: number; height?: number }): string {
  return size.height !== undefined ? `${size.width}×${size.height}` : `${size.width}px`
}
</script>

<template>
  <div
    ref="root"
    class="block-picker-details"
    :class="{ 'block-picker-details--more': moreBelow }"
    role="region"
    tabindex="0"
    :aria-label="t('blocks.pickerDetailsFor', { type: blockLabel })"
    @scroll.passive="measure"
  >
    <div ref="content" class="block-picker-details__content">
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
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;
@use '../assets/scss/mixins';

#{$root} {
  .block-picker-details {
    max-block-size: calc(var(--reka-popover-content-available-height, 100vh) - 2 * var(--k-space-8));
    overflow-y: auto;
    padding: var(--k-space-4);
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);

    @include mixins.focus-ring;
  }
  .block-picker-details__content {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-8);
  }
  .block-picker-details--more {
    mask-image: linear-gradient(to bottom, black calc(100% - 2 * var(--k-space-24)), transparent);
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
