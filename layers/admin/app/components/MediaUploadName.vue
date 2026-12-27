<script setup lang="ts">
import { nameParts } from '../utils/name-parts'

const LONGEST = 48

defineProps<{ name: string }>()
</script>

<template>
  <KestrelUiClipped v-slot="{ shown }" class="media-upload-name" wrap :text="name" :longest="LONGEST"
    ><template v-for="(part, n) in nameParts(shown)" :key="n">{{ part }}<wbr /></template
  ></KestrelUiClipped>
</template>

<style lang="scss" scoped>
.media-upload-name.ui-clipped {
  overflow-wrap: inherit;
}
</style>
