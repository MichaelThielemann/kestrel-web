<script setup lang="ts">
import type { IconSpec } from '#kestrel-admin/utils/icons'
import { isNavItemActive } from '#kestrel-admin/utils/nav-active'
import { RAIL_COLLAPSED } from '#kestrel-admin/utils/rail'
import AdminRailTip from './AdminRailTip.vue'

defineOptions({ inheritAttrs: false })

const props = defineProps<{ to: string; icon: IconSpec; label: string; tip?: string; title?: string; exact?: boolean }>()
const route = useRoute()
const collapsed = inject(RAIL_COLLAPSED, ref(false))
const current = computed(() => (props.exact ? route.path === props.to : isNavItemActive(route.path, props.to)))
</script>

<template>
  <AdminRailTip :label="tip ?? label">
    <NuxtLink
      v-bind="$attrs"
      :to="to"
      class="rail__item"
      :aria-current="current ? 'page' : undefined"
      :title="collapsed ? undefined : title"
    >
      <KestrelUiIcon :name="icon" class="rail__icon" :size="20" />
      <span class="rail__label">{{ label }}</span>
      <slot />
    </NuxtLink>
  </AdminRailTip>
</template>
