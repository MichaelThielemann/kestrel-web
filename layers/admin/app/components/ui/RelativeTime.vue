<script setup lang="ts">
import { computed } from 'vue'
import { humanizeRelativeTime } from '../../utils/humanize'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'

const props = withDefaults(defineProps<{ at: number | null; inline?: boolean; stacked?: boolean }>(), { inline: false, stacked: false })

const { lang, formatDateTime } = useAdminFormat()
const relative = computed(() => (props.at === null ? '' : humanizeRelativeTime(props.at, lang.value)))
const absolute = computed(() => (props.at === null ? '' : formatDateTime(props.at)))
const iso = computed(() => (props.at === null ? undefined : new Date(props.at).toISOString()))
</script>

<template>
  <KestrelUiEmptyText v-if="at === null" as="span" />
  <template v-else-if="inline">
    <time class="ui-relative-time" :datetime="iso"><slot :relative="relative">{{ relative }}</slot></time>
    <span class="ui-relative-time__absolute"> ({{ absolute }})</span>
  </template>
  <span v-else-if="stacked" class="ui-relative-time__stack">
    <time class="ui-relative-time" :datetime="iso"><slot :relative="relative">{{ relative }}</slot></time>
    <span class="ui-relative-time__absolute ui-relative-time__absolute--stacked">{{ absolute }}</span>
  </span>
  <KestrelUiTooltip v-else touch>
    <time class="ui-relative-time ui-relative-time--tip" :datetime="iso" tabindex="0"><slot :relative="relative">{{ relative }}</slot></time>
    <template #content>{{ absolute }}</template>
  </KestrelUiTooltip>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-relative-time--tip {
    text-decoration: underline dotted;
    text-underline-offset: var(--k-space-4);
  }

  .ui-relative-time__stack {
    display: inline-flex;
    flex-direction: column;
    min-width: 0;

    .ui-relative-time {
      white-space: nowrap;
    }
  }

  .ui-relative-time__absolute {
    color: var(--k-text-muted);

    &--stacked {
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
    }
  }
}
</style>
