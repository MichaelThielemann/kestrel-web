import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, vi } from 'vitest'
import type { GraphNode } from '#kestrel-admin/utils/insights-graph'
import InsightsGraphCanvas from './InsightsGraphCanvas.vue'

const node = (id: string): GraphNode => ({ id, kind: 'trigger', label: id, level: 0, trigger: { kind: 'http', count: 1 }, counts: { config: 0, errors: 0, notOk: 0 } })

describe('InsightsGraphCanvas', () => {
  it('fits the view again on the next frame when the number of nodes changes', async () => {
    const wrapper = await mountSuspended(InsightsGraphCanvas, { props: { nodes: [node('a')], edges: [], selectedId: null, dimmed: null } })
    const frames = vi.spyOn(globalThis, 'requestAnimationFrame')
    await wrapper.setProps({ nodes: [node('a'), node('b')] })
    expect(frames.mock.calls.filter(([run]) => run.name === 'showAll')).toHaveLength(1)
    frames.mockRestore()
    wrapper.unmount()
  })
})
