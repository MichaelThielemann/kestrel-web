import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import PresenceStatus from './PresenceStatus.vue'
import PresenceNote from './PresenceNote.vue'

describe('PresenceStatus', () => {
  it('shows nothing while nobody else has the record open', async () => {
    const wrapper = await mountSuspended(PresenceStatus, { props: { names: [] } })
    expect(wrapper.find('.presence-status').exists()).toBe(false)
    expect(wrapper.text()).toBe('')
  })

  it('names one other person, announces it, and offers the full sentence on a focusable control with no native title', async () => {
    const wrapper = await mountSuspended(PresenceStatus, { props: { names: ['Ada'] } })
    const line = wrapper.get('.presence-status')
    expect(line.text()).toBe('Also being edited by Ada')
    expect(line.element.tagName).toBe('BUTTON')
    expect(line.attributes('title')).toBeUndefined()
    expect(wrapper.get('[role="status"]').text()).toBe('Also being edited by Ada')
  })

  it('lists several people with their names exactly as stored', async () => {
    const wrapper = await mountSuspended(PresenceStatus, { props: { names: ['ada', 'Ben', 'CLEO'] } })
    expect(wrapper.get('.presence-status').text()).toBe('Also being edited by ada, Ben, and CLEO')
  })
})

describe('PresenceNote', () => {
  it('names the people present as a warning sentence, and is absent without any', async () => {
    const named = await mountSuspended(PresenceNote, { props: { names: ['Ada', 'Ben'] } })
    expect(named.get('.presence-note').text()).toBe('Also being edited by Ada and Ben.')
    const empty = await mountSuspended(PresenceNote, { props: { names: [] } })
    expect(empty.find('.presence-note').exists()).toBe(false)
  })
})
