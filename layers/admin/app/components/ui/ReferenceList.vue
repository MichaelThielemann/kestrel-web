<script setup lang="ts">
import { computed, resolveComponent } from 'vue'
import { useT } from '#kestrel-admin/composables/useT'
import { wordBreakParts } from '../../utils/word-breaks'
import UiRowList from './RowList.vue'

export interface ReferenceListItem {
  key: string
  label: string
  /** Where the entry opens; without it, as for one that no longer exists, the entry is no link. */
  to?: string
  icon?: string
  /** A short second text after the label, such as the locales of a use. */
  detail?: string
  /** What screen readers hear before `detail`, so the link's name stays clear; not shown. */
  detailLabel?: string
}

const props = defineProps<{
  items: readonly ReferenceListItem[]
  limit?: number
  unfolds?: boolean
  label?: string
  extra?: number
  variant?: 'chips' | 'rows'
}>()
const open = defineModel<boolean>('open', { default: false })

const { t } = useT()
const NuxtLink = resolveComponent('NuxtLink')
const isName = (label: string) => !/\s/.test(label) && wordBreakParts(label).length > 1
const shown = computed(() => (props.limit === undefined ? props.items : props.items.slice(0, props.limit)))
const rest = computed(() => props.items.slice(shown.value.length))
const hidden = computed(() => rest.value.length + (props.extra ?? 0))
</script>

<template>
  <component
    :is="variant === 'rows' ? UiRowList : 'ul'"
    class="ui-reference-list"
    :class="{ 'ui-reference-list--rows': variant === 'rows' }"
    v-bind="variant === 'rows' ? { plain: true } : {}"
    role="list"
  >
    <li v-if="label" class="ui-reference-list__lead">{{ label }}</li>
    <li v-for="item in shown" :key="item.key" class="ui-reference-list__item">
      <component
        :is="item.to ? NuxtLink : 'span'"
        v-bind="item.to ? { to: item.to } : {}"
        class="ui-reference-list__chip"
      >
        <KestrelUiIcon
          v-if="variant !== 'rows'"
          :name="item.icon ?? 'file-text'"
          :size="14"
          class="ui-reference-list__icon"
        />
        <span class="ui-reference-list__text"
          ><span class="ui-reference-list__label" :class="{ 'ui-reference-list__label--name': isName(item.label) }"
            ><KestrelUiBreakableText :text="item.label" /></span
          ><span v-if="item.detail" class="ui-reference-list__detail"
            ><span v-if="item.detailLabel" class="ui-reference-list__sr">{{ ` ${item.detailLabel} ` }}</span
            >{{ item.detail }}</span
          ></span
        >
        <KestrelUiIcon
          v-if="variant === 'rows' && item.to"
          name="chevron-right"
          :size="16"
          class="ui-reference-list__arrow"
        />
      </component>
    </li>
    <li v-if="hidden > 0" class="ui-reference-list__more" :class="{ 'ui-reference-list__more--unfolds': unfolds }">
      <KestrelUiDisclosure v-if="unfolds" v-model:open="open" plain>
        <template #summary>{{ t('refs.referencedByMore', { n: hidden }) }}</template>
        <KestrelUiReferenceList
          v-if="open"
          class="ui-reference-list__rest"
          :items="rest"
          :extra="extra"
          :variant="variant"
        />
      </KestrelUiDisclosure>
      <KestrelUiTooltip v-else touch :disabled="rest.length === 0">
        <span :tabindex="rest.length ? 0 : undefined" :class="{ 'ui-reference-list__more-tip': rest.length }">{{
          t('refs.referencedByMore', { n: hidden })
        }}</span>
        <template #content>{{
          rest.map((item) => (item.detail ? `${item.label} (${item.detail})` : item.label)).join(', ')
        }}</template>
      </KestrelUiTooltip>
    </li>
  </component>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-reference-list {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--k-space-4);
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
    gap: var(--k-space-4);
    min-width: 0;
    max-width: 100%;
    min-block-size: var(--k-h-target-min);
    padding: var(--k-space-2) var(--k-space-6);
    border: var(--k-line) solid var(--k-border);
    border-radius: var(--k-radius-sm);
    background: var(--k-bg-surface);
    color: var(--k-accent);
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);
    font-weight: var(--k-weight-medium);
    text-decoration: none;
    transition:
      background-color var(--k-duration) var(--k-ease),
      border-color var(--k-duration) var(--k-ease);

    &:where(a) {
      @include mixins.hover {
        border-color: var(--k-border-strong);
        background: var(--k-bg-subtle);
        color: var(--k-accent-hover);
        text-decoration: underline;
      }
    }

    &:active {
      background: var(--k-bg-active);
      color: var(--k-accent-active);
    }
  }

  span.ui-reference-list__chip {
    border-color: var(--k-border);
    background: var(--k-bg-surface);
    color: var(--k-text);
    text-decoration: none;
  }

  .ui-reference-list__icon {
    flex: none;
    color: var(--k-text-secondary);
  }

  .ui-reference-list__text {
    min-width: 0;
  }

  .ui-reference-list__label {
    hyphens: auto;
    overflow-wrap: anywhere;
  }

  .ui-reference-list__label--name {
    hyphens: manual;
  }

  .ui-reference-list__detail {
    color: var(--k-text-secondary);
    font-weight: var(--k-weight-regular);
    white-space: nowrap;
  }

  .ui-reference-list__detail::before {
    content: '\00a0·\00a0' / '';
  }

  .ui-reference-list__sr {
    @include mixins.sr-only;
  }

  .ui-reference-list__more-tip {
    text-decoration: underline dotted;
    text-underline-offset: var(--k-space-4);
  }

  .ui-reference-list--rows {
    flex-direction: column;
    align-items: stretch;
    gap: 0;

    .ui-reference-list__chip {
      display: flex;
      min-block-size: var(--k-h-control);
      padding: var(--k-space-4);
      margin-inline: calc(-1 * var(--k-space-4));
      max-width: none;
      border: 0;
      border-radius: var(--k-radius-md);
      background: transparent;
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);

      &:where(a) {
        @include mixins.hover {
          background: var(--k-bg-subtle);
        }
      }
    }

    .ui-reference-list__item {
      display: grid;
    }

    .ui-reference-list__arrow {
      flex: none;
      margin-inline-start: auto;
      color: var(--k-text-muted);
    }
  }

  .ui-reference-list__lead {
    width: 100%;
  }

  .ui-reference-list__more--unfolds {
    width: 100%;
  }

  .ui-reference-list__rest {
    margin-block-start: var(--k-space-4);
  }

  .ui-reference-list__lead,
  .ui-reference-list__more {
    color: var(--k-text-secondary);
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);
  }
}
</style>
