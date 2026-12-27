import { describe, expect, it } from 'vitest'
import type { InsightsManifest } from '#kestrel-admin/types/api'
import { boundaryCast } from '#kestrel/cast'
import manifest from './__fixtures__/insights-manifest.json'
import { buildGraph } from './insights-graph'
import { GRAPH_CARD, GRAPH_LANE, layoutGraph } from './insights-layout'

const typedManifest = boundaryCast<InsightsManifest>(manifest, 'json')

describe('layoutGraph', () => {
  it('yields a distinct, finite position for every node', () => {
    const { nodes } = buildGraph(typedManifest)
    const { positions } = layoutGraph(nodes)
    expect(positions.size).toBe(nodes.length)
    const seen = new Set<string>()
    for (const node of nodes) {
      const pos = positions.get(node.id)
      expect(pos).toBeDefined()
      expect(Number.isFinite(pos?.x)).toBe(true)
      expect(Number.isFinite(pos?.y)).toBe(true)
      const key = `${pos?.x},${pos?.y}`
      expect(seen.has(key)).toBe(false)
      seen.add(key)
    }
  })

  it('opens one lane per level, triggers first, left to right', () => {
    const { nodes } = buildGraph(typedManifest)
    const { lanes } = layoutGraph(nodes)
    expect(lanes.map((lane) => lane.level)).toEqual([0, 1, 2])
    expect(lanes.map((lane) => lane.x)).toEqual([
      0,
      GRAPH_LANE.width + GRAPH_LANE.gap,
      2 * (GRAPH_LANE.width + GRAPH_LANE.gap),
    ])
    expect(lanes.map((lane) => lane.count)).toEqual([3, 6, 2])
  })

  it('starts at the first level when the triggers are off', () => {
    const { nodes } = buildGraph(typedManifest, { triggers: false })
    const { lanes } = layoutGraph(nodes)
    expect(lanes.map((lane) => lane.level)).toEqual([1, 2])
    expect(lanes[0]?.x).toBe(0)
  })

  it('keeps every card inside the lane of its level and every lane as tall as the tallest column', () => {
    const { nodes } = buildGraph(typedManifest)
    const { positions, lanes } = layoutGraph(nodes)
    for (const node of nodes) {
      const lane = lanes.find((l) => l.level === node.level)!
      const pos = positions.get(node.id)!
      expect(pos.x).toBeGreaterThanOrEqual(lane.x)
      expect(pos.x + GRAPH_CARD.width).toBeLessThanOrEqual(lane.x + lane.width)
      expect(pos.y).toBeGreaterThanOrEqual(GRAPH_LANE.head)
      expect(pos.y + GRAPH_CARD.height + GRAPH_LANE.foot).toBeLessThanOrEqual(lane.height)
    }
    expect(new Set(lanes.map((lane) => lane.height)).size).toBe(1)
  })

  it('never overlaps two cards of one lane', () => {
    const { nodes } = buildGraph(typedManifest)
    const { positions } = layoutGraph(nodes)
    for (const level of [0, 1, 2]) {
      const ys = nodes
        .filter((n) => n.level === level)
        .map((n) => positions.get(n.id)!.y)
        .sort((a, b) => a - b)
      for (let i = 1; i < ys.length; i++) expect(ys[i]! - ys[i - 1]!).toBeGreaterThanOrEqual(GRAPH_CARD.height)
    }
  })

  it('lays out an empty graph without lanes', () => {
    expect(layoutGraph([])).toEqual({ positions: new Map(), lanes: [] })
  })

  it('keeps the cards of a lane in name order, whichever connections are shown', () => {
    const plain = buildGraph(typedManifest, { contracts: true, pipelines: false, triggers: false, events: false })
    const full = buildGraph(typedManifest)
    const before = layoutGraph(plain.nodes).positions
    const after = layoutGraph(full.nodes.filter((n) => n.kind === 'module')).positions
    for (const node of plain.nodes) expect(after.get(node.id)).toEqual(before.get(node.id))
    const level1 = plain.nodes
      .filter((n) => n.level === 1)
      .sort((a, b) => before.get(a.id)!.y - before.get(b.id)!.y)
      .map((n) => n.label)
    expect(level1).toEqual([...level1].sort((a, b) => a.localeCompare(b)))
  })
})
