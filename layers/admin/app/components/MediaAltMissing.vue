<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'

const { t } = useT()
</script>

<template>
  <KestrelUiBadge variant="warning" class="media-alt-missing" data-test="media-alt-missing">{{
    t('media.altMissing')
  }}</KestrelUiBadge>
</template>

<style lang="scss" scoped>
.media-alt-missing {
  align-self: flex-start;
  max-inline-size: 100%;
}
</style>
