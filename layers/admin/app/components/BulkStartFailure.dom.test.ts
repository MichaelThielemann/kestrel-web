import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, expect, it, vi } from 'vitest'
import type { StartFailure } from '../composables/useBulkStart'
import BulkStartFailure from './BulkStartFailure.vue'

afterEach(() => {
  vi.restoreAllMocks()
})

it.each<[string, Partial<StartFailure>, string]>([
  ['a refusal of the server', { refused: true }, 'ui-alert--warning'],
  ['a failure', {}, 'ui-alert--error'],
  ['an ended session', { signedOut: true }, 'session-notice'],
])('shows %s in its tone and scrolls it into view', async (_case, over, shown) => {
  const seen: unknown[] = []
  HTMLElement.prototype.scrollIntoView = function scrolled(options) {
    seen.push([this.querySelector('.ui-alert')?.className, options])
  }
  const wrapper = await mountSuspended(BulkStartFailure, {
    props: { failure: { text: 'The job was not started.', signedOut: false, refused: false, ...over } },
  })
  expect(wrapper.get('.ui-alert').classes()).toContain(shown)
  expect(seen).toEqual([[wrapper.get('.ui-alert').attributes('class'), { block: 'nearest' }]])
  wrapper.unmount()
})
