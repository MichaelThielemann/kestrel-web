<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ text: string }>()

const { t } = useT()
</script>

<template>
  <KestrelUiDisclosure class="server-message" plain>
    <template #summary>{{ t('reason.serverMessage') }}</template>
    <KestrelUiCode class="server-message__text" lang="en" plain>{{ text }}</KestrelUiCode>
  </KestrelUiDisclosure>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} .server-message .server-message__text {
  hyphens: manual;
  overflow-wrap: anywhere;
}
</style>
