import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import ReplicationCommand from './ReplicationCommand.vue'

describe('replication command', () => {
  it('keeps a word together unless it is longer than a narrow screen holds', async () => {
    const generation = '20261223T104816Z-01a2a28419e401a2a28419e4dddad304a1f698ae2285'
    const wrapper = await mountSuspended(ReplicationCommand, {
      props: { command: `kestrel restore --at 2026-03-04T05:06:07Z ${generation}` },
    })
    expect(wrapper.findAll('.replication-command__word--long').map((word) => word.text())).toEqual([generation])
    expect(wrapper.text()).toBe(`kestrel restore --at 2026-03-04T05:06:07Z ${generation}`)
  })
})
