<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { ADMIN_PORTAL_ID, setAdminPortalHost } from '#kestrel-admin/composables/useAdminPortal'
import { useTheme } from '#kestrel-admin/composables/useTheme'

const { theme } = useTheme()
const host = ref<HTMLElement | null>(null)

onMounted(() => setAdminPortalHost(host.value))
onUnmounted(() => setAdminPortalHost(null))
</script>

<template>
  <Teleport to="body">
    <div :id="ADMIN_PORTAL_ID" ref="host" class="admin-portal" :data-theme="theme" />
  </Teleport>
</template>
