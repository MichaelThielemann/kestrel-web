import dagre from '@dagrejs/dagre'
import { boundaryCast } from '#kestrel/cast'
import type { GraphNode } from '#kestrel-admin/utils/insights-graph'

export const GRAPH_CARD = { width: 164, height: 40 } as const
export const GRAPH_LANE = { width: 188, gap: 52, head: 44, foot: 16 } as const

export interface GraphLane {
  /** The dependency level the lane holds; 0 holds the triggers. */
  level: number
  x: number
  width: number
  height: number
  count: number
}

export interface GraphLayout {
  positions: Map<string, { x: number; y: number }>
  lanes: GraphLane[]
}

/**
 * Puts every node in the lane of its dependency level, the cards of a lane in name order whatever connections are
 * shown. dagre is handed the levels as ranks instead of ranking the nodes itself, and no edges, so that its order
 * within a rank is the insertion order; it counts two ranks per layer because the ranks between are reserved for
 * edge labels.
 */
export function layoutGraph(nodes: GraphNode[]): GraphLayout {
  if (nodes.length === 0) return { positions: new Map(), lanes: [] }

  const graph = new dagre.graphlib.Graph()
  graph.setDefaultEdgeLabel(() => ({}))
  graph.setGraph({ rankdir: 'LR', ranker: 'none', nodesep: 16, ranksep: GRAPH_LANE.gap })

  const ordered = [...nodes].sort((a, b) => a.label.localeCompare(b.label) || a.id.localeCompare(b.id))
  for (const node of ordered) graph.setNode(node.id, { ...GRAPH_CARD, rank: node.level * 2 })

  dagre.layout(graph)

  const levels = [...new Set(nodes.map((node) => node.level))].sort((a, b) => a - b)
  const centers = new Map<string, number>()
  for (const node of nodes) centers.set(node.id, boundaryCast<{ y: number }>(graph.node(node.id), 'host').y)
  const top = Math.min(...centers.values()) - GRAPH_CARD.height / 2
  const bottom = Math.max(...centers.values()) + GRAPH_CARD.height / 2
  const height = GRAPH_LANE.head + (bottom - top) + GRAPH_LANE.foot

  const lanes: GraphLane[] = levels.map((level, column) => ({
    level,
    x: column * (GRAPH_LANE.width + GRAPH_LANE.gap),
    width: GRAPH_LANE.width,
    height,
    count: nodes.filter((node) => node.level === level).length,
  }))

  const positions = new Map<string, { x: number; y: number }>()
  for (const node of nodes) {
    const lane = lanes.find((l) => l.level === node.level)
    if (lane === undefined) continue
    positions.set(node.id, {
      x: lane.x + (GRAPH_LANE.width - GRAPH_CARD.width) / 2,
      y: GRAPH_LANE.head + ((centers.get(node.id) ?? 0) - GRAPH_CARD.height / 2 - top),
    })
  }
  return { positions, lanes }
}
