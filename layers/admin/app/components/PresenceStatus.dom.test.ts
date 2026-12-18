import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { nextTick } from 'vue'
import PresenceStatus from './PresenceStatus.vue'
import PresenceNote from './PresenceNote.vue'

describe('PresenceStatus', () => {
  it('shows nothing while nobody else has the record open', async () => {
    const wrapper = await mountSuspended(PresenceStatus, { props: { names: [] } })
    expect(wrapper.find('.presence-status').exists()).toBe(false)
    expect(wrapper.text()).toBe('')
  })

  it('shows the name beside the icon, announces the full sentence, and describes the focusable control with it, with no native title', async () => {
    const wrapper = await mountSuspended(PresenceStatus, { props: { names: ['Ada'] }, attachTo: document.body })
    const line = wrapper.get('.presence-status')
    expect(wrapper.get('.presence-status__line').text()).toBe('Ada')
    expect(line.element.tagName).toBe('BUTTON')
    expect(line.attributes('title')).toBeUndefined()
    expect(document.getElementById(line.attributes('aria-describedby') ?? '')?.textContent).toBe('Also being edited by Ada')
    expect(wrapper.get('[role="status"]').text()).toBe('Also being edited by Ada')
    wrapper.unmount()
  })

  it('lists several people with their names exactly as stored', async () => {
    const wrapper = await mountSuspended(PresenceStatus, { props: { names: ['ada', 'Ben', 'CLEO'] } })
    expect(wrapper.get('.presence-status__line').text()).toBe('ada, Ben, CLEO')
    expect(wrapper.get('[role="status"]').text()).toBe('Also being edited by ada, Ben, and CLEO')
  })

  it('shows the number of people in place of the names once not even the first name fits', async () => {
    const callbacks: (() => void)[] = []
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: () => void) { callbacks.push(callback) }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    })
    onTestFinished(() => { vi.unstubAllGlobals() })
    const wrapper = await mountSuspended(PresenceStatus, { props: { names: ['jonas.weber', 'mara'] } })
    const box = wrapper.get('.presence-status__text').element
    const probe = wrapper.get('.presence-status__probe').element
    Object.defineProperty(box, 'clientWidth', { configurable: true, value: 20 })
    Object.defineProperty(probe, 'offsetWidth', { configurable: true, value: 80 })
    callbacks.forEach((callback) => callback())
    await nextTick()
    expect(wrapper.get('.presence-status__count').text()).toBe('2')
    expect(wrapper.get('.presence-status__line').attributes('aria-hidden')).toBe('true')
    expect(wrapper.find('.presence-status__icon').exists()).toBe(true)

    Object.defineProperty(box, 'clientWidth', { configurable: true, value: 120 })
    callbacks.forEach((callback) => callback())
    await nextTick()
    expect(wrapper.find('.presence-status__count').exists()).toBe(false)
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
