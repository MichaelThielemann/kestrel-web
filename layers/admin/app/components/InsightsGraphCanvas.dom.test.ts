import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, vi } from 'vitest'
import type { GraphNode } from '#kestrel-admin/utils/insights-graph'
import { VueFlow } from '@vue-flow/core'
import { CONNECTION_DASHES } from '../utils/insights-connections'
import InsightsGraphCanvas from './InsightsGraphCanvas.vue'

const node = (id: string): GraphNode => ({
  id,
  kind: 'trigger',
  label: id,
  level: 0,
  trigger: { kind: 'http', count: 1 },
  counts: { config: 0, errors: 0, notOk: 0 },
})

describe('InsightsGraphCanvas', () => {
  it('fits the view again on the next frame when the number of nodes changes', async () => {
    const wrapper = await mountSuspended(InsightsGraphCanvas, {
      props: { nodes: [node('a')], edges: [], selectedId: null, dimmed: null },
    })
    const frames = vi.spyOn(globalThis, 'requestAnimationFrame')
    await wrapper.setProps({ nodes: [node('a'), node('b')] })
    expect(frames.mock.calls.filter(([run]) => run.name === 'showAll')).toHaveLength(1)
    frames.mockRestore()
    wrapper.unmount()
  })

  it('keeps the view when the same graph arrives again', async () => {
    const wrapper = await mountSuspended(InsightsGraphCanvas, {
      props: { nodes: [node('a')], edges: [], selectedId: null, dimmed: null },
    })
    const frames = vi.spyOn(globalThis, 'requestAnimationFrame')
    await wrapper.setProps({ nodes: [node('a')] })
    expect(frames.mock.calls.filter(([run]) => run.name === 'showAll')).toHaveLength(0)
    frames.mockRestore()
    wrapper.unmount()
  })

  it('takes the dash of every kind of connection from the one list, each pattern its own', async () => {
    const kinds = ['contract', 'contract-optional', 'event', 'pipeline', 'trigger'] as const
    const edges = kinds.map((kind) => ({
      id: kind,
      source: 'a',
      target: 'b',
      kind,
      label: kind,
      sourceHandle: 'out',
      targetHandle: 'in',
    }))
    const wrapper = await mountSuspended(InsightsGraphCanvas, {
      props: { nodes: [node('a'), node('b')], edges, selectedId: null, dimmed: null },
    })

    const drawn = wrapper.getComponent(VueFlow).props('edges') ?? []
    expect(drawn.map((edge) => edge.style)).toEqual(
      kinds.map((kind) => ({ '--insights-edge-dash': CONNECTION_DASHES[kind] })),
    )
    expect(new Set(kinds.map((kind) => CONNECTION_DASHES[kind])).size).toBe(kinds.length)
    wrapper.unmount()
  })
})
