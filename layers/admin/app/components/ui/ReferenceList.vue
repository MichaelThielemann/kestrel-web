<script setup lang="ts">
import { computed } from 'vue'
import { useT } from '#kestrel-admin/composables/useT'

export interface ReferenceListItem {
  key: string
  label: string
  to: string
  icon?: string
}

const props = defineProps<{
  items: readonly ReferenceListItem[]
  limit?: number
  label?: string
  extra?: number
}>()

const { t } = useT()
const shown = computed(() => (props.limit === undefined ? props.items : props.items.slice(0, props.limit)))
const rest = computed(() => props.items.slice(shown.value.length))
const hidden = computed(() => rest.value.length + (props.extra ?? 0))
</script>

<template>
  <ul class="ui-reference-list" role="list">
    <li v-if="label" class="ui-reference-list__lead">{{ label }}</li>
    <li v-for="item in shown" :key="item.key" class="ui-reference-list__item">
      <NuxtLink :to="item.to" class="ui-reference-list__chip" :title="item.label">
        <KestrelUiIcon :name="item.icon ?? 'file-text'" :size="14" class="ui-reference-list__icon" />
        <span class="ui-reference-list__label">{{ item.label }}</span>
      </NuxtLink>
    </li>
    <li v-if="hidden > 0" class="ui-reference-list__more" :title="rest.map((item) => item.label).join(', ') || undefined">{{ t('refs.referencedByMore', { n: hidden }) }}</li>
  </ul>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-reference-list {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1);
    min-width: 0;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .ui-reference-list__item {
    min-width: 0;
    max-width: 100%;
  }

  .ui-reference-list__chip {
    @include mixins.focus-ring;

    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    min-width: 0;
    max-width: 100%;
    padding: var(--space-1) var(--space-2);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-full);
    background: var(--color-surface-2);
    color: var(--color-text);
    font-size: var(--text-xs);
    line-height: var(--leading-normal);
    text-decoration: none;

    &:hover {
      border-color: var(--color-border-strong);
      background: var(--color-hover);
      text-decoration: underline;
    }
  }

  .ui-reference-list__icon {
    flex: none;
    color: var(--color-text-muted);
  }

  .ui-reference-list__label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .ui-reference-list__lead,
  .ui-reference-list__more {
    color: var(--color-text-muted);
    font-size: var(--text-xs);
  }
}
</style>
