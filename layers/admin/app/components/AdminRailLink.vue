<script setup lang="ts">
import type { IconSpec } from '#kestrel-admin/utils/icons'
import { isNavItemActive } from '#kestrel-admin/utils/nav-active'
import AdminRailTip from './AdminRailTip.vue'

defineOptions({ inheritAttrs: false })

const props = defineProps<{ to: string; icon: IconSpec; label: string; tip?: string; exact?: boolean }>()
const route = useRoute()
const current = computed(() => (props.exact ? route.path === props.to : isNavItemActive(route.path, props.to)))

const labelRef = ref<HTMLElement | null>(null)
const truncated = ref(false)
let observer: ResizeObserver | null = null

function measure() {
  const el = labelRef.value
  truncated.value = el !== null && el.clientWidth > 1 && el.scrollWidth > el.clientWidth
}

const stopLabelWatch = watch(() => props.label, () => nextTick(measure))

onMounted(() => {
  measure()
  if (typeof ResizeObserver === 'undefined' || labelRef.value === null) return
  observer = new ResizeObserver(measure)
  observer.observe(labelRef.value)
})

onUnmounted(() => {
  stopLabelWatch()
  observer?.disconnect()
  observer = null
})
</script>

<template>
  <AdminRailTip :label="tip ?? label" :force="truncated">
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
