<script setup lang="ts">
import { humanizeFieldName } from '../utils/humanize'
import { resolveLocalized } from '#kestrel-admin/utils/localized'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useCollections } from '#kestrel-admin/composables/useCollections'
import { useT } from '#kestrel-admin/composables/useT'

const { t, lang } = useT()
const { collections } = useCollections()
const capabilities = useCapabilities()
const railCollections = computed(() => collections.value
  .filter((c) => c.nav !== false && c.placement === 'rail' && capabilities.hasVerb(c.name, 'listAll'))
  .map((c) => ({ name: c.name, icon: c.icon ?? 'file-text', label: resolveLocalized(c.label?.plural, lang.value) ?? humanizeFieldName(c.name) })))
</script>

<template>
  <nav class="admin-nav" :aria-label="t('nav.collections')">
    <KestrelAdminRailLink
      v-for="c in railCollections"
      :key="c.name"
      :to="`/admin/${c.name}`"
      class="admin-nav__link"
      :icon="c.icon"
      :label="c.label"
      :title="c.label"
    />

    <KestrelAdminRailLink
      v-if="capabilities.has('listMediaFolders')"
      to="/admin/media"
      class="admin-nav__link"
      icon="image"
      :label="t('media.title')"
      :title="t('media.title')"
    />
  </nav>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .admin-nav {
    display: flex;
    flex-direction: column;
  }
}
</style>
