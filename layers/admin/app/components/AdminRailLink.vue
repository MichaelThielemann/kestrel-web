<script setup lang="ts">
import type { IconSpec } from '#kestrel-admin/utils/icons'
import { isNavItemActive } from '#kestrel-admin/utils/nav-active'
import { useTruncated } from '#kestrel-admin/composables/useTruncated'
import AdminRailTip from './AdminRailTip.vue'

defineOptions({ inheritAttrs: false })

const props = defineProps<{ to: string; icon: IconSpec; label: string; tip?: string; exact?: boolean }>()
const route = useRoute()
const current = computed(() => (props.exact ? route.path === props.to : isNavItemActive(route.path, props.to)))

const labelRef = ref<HTMLElement | null>(null)
const truncated = useTruncated(labelRef, () => props.label)
</script>

<template>
  <AdminRailTip :label="tip ?? label" :force="truncated || tip !== undefined">
    <NuxtLink
      v-bind="$attrs"
      :to="to"
      class="rail__item"
      :aria-current="current ? 'page' : undefined"
    >
      <KestrelUiIcon :name="icon" class="rail__icon" :size="20" />
      <span ref="labelRef" class="rail__label">{{ label }}</span>
      <slot />
    </NuxtLink>
  </AdminRailTip>
</template>
