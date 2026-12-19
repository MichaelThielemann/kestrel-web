<script setup lang="ts">
import type { GraphEdge, GraphNode } from '#kestrel-admin/utils/insights-graph'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ nodes: GraphNode[]; edges: GraphEdge[]; selectedId: string | null; dimmed: ReadonlySet<string> | null }>()
defineEmits<{ select: [id: string | null] }>()

const { t } = useT()

defineExpose({ fitView: () => {}, zoomIn: () => {}, zoomOut: () => {}, focusNode: () => {} })
</script>

<template>
  <p class="insights-graph__unavailable" role="status">{{ t('insights.graph.unavailable') }}</p>
</template>
