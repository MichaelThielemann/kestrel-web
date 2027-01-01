<script setup lang="ts">
import { VueFlow, useVueFlow, Position, MarkerType } from '@vue-flow/core'
import type { Edge, Node } from '@vue-flow/core'
import type { GraphEdge, GraphNode } from '#kestrel-admin/utils/insights-graph'
import { GRAPH_CARD, layoutGraph } from '#kestrel-admin/utils/insights-layout'
import { CONNECTION_DASHES } from '#kestrel-admin/utils/insights-connections'
import { useMediaQuery } from '#kestrel-admin/composables/useMediaQuery'

const props = defineProps<{
  nodes: GraphNode[]
  edges: GraphEdge[]
  selectedId: string | null
  dimmed: ReadonlySet<string> | null
}>()
const emit = defineEmits<{ select: [id: string | null] }>()

const FIT_PADDING = 16
const MARKER_COLOR = {
  contract: 'var(--k-border-strong)',
  'contract-optional': 'var(--k-border-strong)',
  pipeline: 'var(--k-accent)',
  trigger: 'var(--k-warning-icon)',
  event: 'var(--k-link-visited)',
} as const

const { zoomIn, zoomOut, setCenter, setViewport, getSelectedNodes, viewport } = useVueFlow()

const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')

const layout = computed(() => layoutGraph(props.nodes))

const laneNodes = computed<Node[]>(() =>
  layout.value.lanes.map((lane) => ({
    id: `lane:${lane.level}`,
    type: 'lane',
    position: { x: lane.x, y: 0 },
    data: { level: lane.level },
    style: { width: `${lane.width}px`, height: `${lane.height}px` },
    draggable: false,
    selectable: false,
    focusable: false,
    connectable: false,
    zIndex: -1,
  })),
)

const cardNodes = computed<Node[]>(() =>
  props.nodes.map((n) => ({
    id: n.id,
    type: n.kind,
    position: layout.value.positions.get(n.id) ?? { x: 0, y: 0 },
    data: { ...n, dim: props.dimmed !== null && !props.dimmed.has(n.id) },
    selected: n.id === props.selectedId,
    draggable: false,
    focusable: true,
    ariaLabel: n.kind === 'module' ? n.label : undefined,
    sourcePosition: Position.Right,
    targetPosition: Position.Left,
    style: { width: `${GRAPH_CARD.width}px`, height: `${GRAPH_CARD.height}px` },
  })),
)

const flowNodes = computed<Node[]>(() => [...laneNodes.value, ...cardNodes.value])

const flowEdges = computed<Edge[]>(() =>
  props.edges.map((e) => {
    const focused = props.selectedId !== null
    const active = focused && (e.source === props.selectedId || e.target === props.selectedId)
    const searched = props.dimmed !== null && !(props.dimmed.has(e.source) && props.dimmed.has(e.target))
    const dim = focused ? !active : searched
    return {
      id: e.id,
      source: e.source,
      target: e.target,
      sourceHandle: e.sourceHandle,
      targetHandle: e.targetHandle,
      animated: !reducedMotion.value && e.kind === 'pipeline',
      style: { '--insights-edge-dash': CONNECTION_DASHES[e.kind] },
      class: [
        'insights-graph-edge',
        `insights-graph-edge--${e.kind}`,
        active ? 'insights-graph-edge--active' : '',
        dim ? 'insights-graph-edge--dim' : '',
      ],
      markerEnd: {
        type: MarkerType.ArrowClosed,
        color: active && e.kind.startsWith('contract') ? 'var(--k-accent)' : MARKER_COLOR[e.kind],
        width: 14,
        height: 14,
      },
      focusable: false,
    }
  }),
)

watch(getSelectedNodes, (nodes) => {
  const id = nodes[0]?.id ?? null
  if (id !== props.selectedId) emit('select', id)
})

const background = computed(() => {
  const { x, y, zoom } = viewport.value
  const cell = 20 * zoom
  return { backgroundSize: `${cell}px ${cell}px`, backgroundPosition: `${x}px ${y}px` }
})

function showAll() {
  const first = layout.value.lanes[0]
  void setViewport({ x: FIT_PADDING - (first?.x ?? 0), y: FIT_PADDING, zoom: 1 })
}

let fitFrame: number | null = null
function refit() {
  if (fitFrame !== null) cancelAnimationFrame(fitFrame)
  fitFrame = requestAnimationFrame(showAll)
}
watch([() => layout.value.lanes.length, () => props.nodes.length], refit)
onUnmounted(() => {
  if (fitFrame !== null) cancelAnimationFrame(fitFrame)
})

function focusNode(id: string) {
  const position = layout.value.positions.get(id)
  if (position === undefined) return
  void setCenter(position.x + GRAPH_CARD.width / 2, position.y + GRAPH_CARD.height / 2, {
    zoom: Math.max(viewport.value.zoom, 0.8),
    duration: reducedMotion.value ? 0 : 200,
  })
}

const zoom = computed(() => Math.round(viewport.value.zoom * 100))

defineExpose({ fitView: showAll, zoomIn: () => zoomIn(), zoomOut: () => zoomOut(), focusNode, zoom })
</script>

<template>
  <VueFlow
    :nodes="flowNodes"
    :edges="flowEdges"
    :nodes-connectable="false"
    :nodes-draggable="false"
    :nodes-focusable="true"
    :edges-focusable="false"
    :min-zoom="1"
    :max-zoom="2"
    :pan-on-scroll="true"
    :zoom-on-scroll="false"
    :zoom-on-double-click="false"
    :style="background"
    class="insights-graph-canvas"
    @init="refit"
  >
    <template #node-lane="nodeProps">
      <KestrelInsightsGraphLane :level="nodeProps.data.level" />
    </template>
    <template #node-module="nodeProps">
      <KestrelInsightsGraphNode :data="nodeProps.data" :selected="nodeProps.selected" />
    </template>
    <template #node-trigger="nodeProps">
      <KestrelInsightsGraphNode :data="nodeProps.data" :selected="nodeProps.selected" />
    </template>
  </VueFlow>
</template>

<style>
@import '@vue-flow/core/dist/style.css';
</style>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .insights-graph-canvas {
    width: 100%;
    height: 100%;
    background-color: var(--k-bg-surface);
    background-image: radial-gradient(var(--k-border) 1px, transparent 1px);

    .vue-flow__node {
      background: transparent;
      border: none;
      padding: 0;

      &:focus-visible {
        outline: var(--k-focus-width) solid var(--k-focus-ring);
        outline-offset: var(--k-focus-offset);
        border-radius: var(--k-radius-lg);
      }
    }

    .vue-flow__node-lane {
      pointer-events: none;

      .nodrag {
        pointer-events: auto;
      }
    }

    .vue-flow__handle {
      width: 1px;
      height: 1px;
      min-width: 0;
      min-height: 0;
      border: 0;
      background: transparent;
      opacity: 0;
    }

    .vue-flow__edge-path {
      stroke: var(--k-border-strong);
      stroke-width: 1.25;
    }

    .insights-graph-edge .vue-flow__edge-path {
      stroke-dasharray: var(--insights-edge-dash, none);
    }

    .insights-graph-edge--pipeline .vue-flow__edge-path {
      stroke: var(--k-accent);
      stroke-width: 2;
    }

    .insights-graph-edge--trigger .vue-flow__edge-path {
      stroke: var(--k-warning-icon);
    }

    .insights-graph-edge--event .vue-flow__edge-path {
      stroke: var(--k-link-visited);
      stroke-width: 2;
    }

    .insights-graph-edge--active:not(.insights-graph-edge--contract-optional) .vue-flow__edge-path {
      stroke-width: 2.25;
    }

    .insights-graph-edge--active.insights-graph-edge--contract .vue-flow__edge-path,
    .insights-graph-edge--active.insights-graph-edge--contract-optional .vue-flow__edge-path {
      stroke: var(--k-accent);
    }

    .insights-graph-edge--dim {
      opacity: 0.15;
    }

    .vue-flow__background {
      background: transparent;
    }
  }
}
</style>
