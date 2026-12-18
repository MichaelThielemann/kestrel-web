<script setup lang="ts">
import { useDeadLetterCount } from '#kestrel-admin/composables/useDeadLetterCount'
import { useT } from '#kestrel-admin/composables/useT'

const { t } = useT()
const { count } = useDeadLetterCount()
const dead = computed(() => t(count.value === 1 ? 'nav.systemDead_one' : 'nav.systemDead_other', { n: count.value }))
const tip = computed(() => (count.value > 0 ? `${t('nav.system')} · ${dead.value}` : t('nav.system')))
</script>

<template>
  <KestrelAdminRailLink to="/admin/system" class="rail__item--system" icon="settings" :label="t('nav.system')" :tip="tip">
    <template v-if="count > 0">
      <KestrelUiBadge variant="counter" class="rail__badge" aria-hidden="true">{{ count }}</KestrelUiBadge>
      <span class="rail__sr">{{ dead }}</span>
    </template>
  </KestrelAdminRailLink>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .rail__sr {
    @include mixins.sr-only;
  }
}
</style>
