<script setup lang="ts">
import { useSystemAttention } from '#kestrel-admin/composables/useSystemAttention'
import { useT } from '#kestrel-admin/composables/useT'

const { t } = useT()
const { areas, errors } = useSystemAttention({ poll: true })
const todo = computed(() =>
  t('nav.systemAttention', { areas: areas.value.map((area) => t(`system.tabs.${area}`)).join(', ') }),
)
const tip = computed(() => (areas.value.length > 0 ? `${t('nav.system')} · ${todo.value}` : undefined))
</script>

<template>
  <KestrelAdminRailLink
    to="/admin/system"
    class="rail__item--system"
    icon="settings"
    :label="t('nav.system')"
    :tip="tip"
  >
    <template v-if="areas.length > 0">
      <KestrelUiBadge
        variant="counter"
        :tone="errors.length > 0 ? 'danger' : 'warning'"
        size="sm"
        class="rail__badge"
        aria-hidden="true"
        >{{ areas.length }}</KestrelUiBadge
      >
      <span class="rail__sr">{{ todo }}</span>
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
