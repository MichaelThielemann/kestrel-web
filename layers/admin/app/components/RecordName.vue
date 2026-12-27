<script setup lang="ts">
import { nameParts } from '../utils/name-parts'

defineProps<{ name: string; to?: string; untitled?: boolean; file?: boolean }>()
</script>

<template>
  <NuxtLink v-if="to" class="record-name" :class="{ 'record-name--untitled': untitled }" :to="to" tabindex="-1"
    ><slot>{{ name }}</slot></NuxtLink
  >
  <span v-else class="record-name" :class="{ 'record-name--untitled': untitled, 'record-name--file': file }"
    ><slot
      ><template v-if="file"
        ><template v-for="(part, n) in nameParts(name)" :key="n">{{ part }}<wbr /></template></template
      ><template v-else>{{ name }}</template></slot
    ></span
  >
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .record-name {
    color: var(--k-text);
    font-size: var(--k-text-md);
    font-weight: var(--k-weight-medium);
    line-height: var(--k-leading-md);
    text-decoration: none;
    hyphens: auto;
    overflow-wrap: anywhere;
  }

  .record-name--file {
    hyphens: manual;
  }

  a.record-name {
    @include mixins.hover {
      text-decoration: underline;
    }
  }

  .record-name--untitled {
    color: var(--k-text-muted);
  }
}
</style>
