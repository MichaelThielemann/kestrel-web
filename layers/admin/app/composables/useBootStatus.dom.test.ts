import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { setResponseStatus } from 'h3'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { fixOf, plainText, technicalOf } from '../utils/display-text'
import { holdSystemManager } from '../utils/reason-text'
import { useBootStatus } from './useBootStatus'

const SECRET = 'rollback failed, the store refuses every call'
const failedBoot = {
  method: 'GET' as const,
  handler: (event: Parameters<typeof setResponseStatus>[0]) => {
    setResponseStatus(event, 503)
    return { ready: false, state: 'failed', code: 'failed', error: `persistence/sqlite: ${SECRET}` }
  },
}

let status: ReturnType<typeof useBootStatus> | undefined

const Probe = defineComponent({
  setup() {
    status = useBootStatus()
    return () => h('p')
  },
})

const done: (() => void)[] = []

async function booted() {
  done.push(registerEndpoint('/api/admin/ready', failedBoot), registerEndpoint('/api/ready', failedBoot))
  const wrapper = await mountSuspended(Probe)
  done.push(() => wrapper.unmount())
  await vi.waitFor(() => expect(status?.failed.value).toBe(true))
  return status?.error.value ?? ''
}

afterEach(() => {
  done.splice(0).forEach((undo) => undo())
  clearNuxtState()
  holdSystemManager(false)
})

describe('useBootStatus', () => {
  it('leaves what to do to the screen, and gives a reader nobody knows nothing of the text of the server', async () => {
    const shown = await booted()

    expect(plainText(shown)).not.toContain(SECRET)
    expect(fixOf(shown)).toBeUndefined()
  })

  it('gives an account known to manage the system the text apart from the sentence', async () => {
    holdSystemManager(true)
    const shown = await booted()

    expect(
      technicalOf(shown)
        .filter((part) => part.server)
        .map((part) => part.text),
    ).toEqual([SECRET])
  })
})
