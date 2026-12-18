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

  it('keeps an empty slot with nothing to focus while the editor tracks presence and nobody else is there', async () => {
    const wrapper = await mountSuspended(PresenceStatus, { props: { names: [], enabled: true } })
    expect(wrapper.find('.presence-slot').exists()).toBe(true)
    expect(wrapper.find('.presence-slot').text()).toBe('')
    expect(wrapper.find('button').exists()).toBe(false)
    await wrapper.setProps({ names: ['Ada'] })
    expect(wrapper.get('.presence-slot .presence-status__names').text()).toBe('Ada')
  })

  it('shows the name beside the icon and names the focusable control with what it shows and the full sentence, which it also announces', async () => {
    const wrapper = await mountSuspended(PresenceStatus, { props: { names: ['Ada'] }, attachTo: document.body })
    const control = wrapper.get('.presence-status')
    expect(wrapper.get('.presence-status__line').text()).toBe('Ada')
    expect(control.element.tagName).toBe('BUTTON')
    expect(control.attributes('title')).toBeUndefined()
    expect(control.attributes('aria-label')).toBe('Ada – Also being edited by Ada')
    expect(control.attributes('aria-describedby')).toBeUndefined()
    expect(wrapper.get('[role="status"]').text()).toBe('Also being edited by Ada')
    wrapper.unmount()
  })

  it('lists several people with their names exactly as stored', async () => {
    const wrapper = await mountSuspended(PresenceStatus, { props: { names: ['ada', 'Ben', 'CLEO'] } })
    expect(wrapper.get('.presence-status__line').text()).toBe('ada, Ben, CLEO')
    expect(wrapper.get('[role="status"]').text()).toBe('Also being edited by ada, Ben, and CLEO')
  })

  describe('in less room than the names need', () => {
    async function fitted(names: string[], room: number, widthOf: (text: string) => number) {
      const callbacks: (() => void)[] = []
      vi.stubGlobal('ResizeObserver', class {
        constructor(callback: () => void) { callbacks.push(callback) }
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
      })
      onTestFinished(() => { vi.unstubAllGlobals() })
      const wrapper = await mountSuspended(PresenceStatus, { props: { names } })
      Object.defineProperty(wrapper.get('.presence-slot').element, 'clientWidth', { configurable: true, value: room })
      for (const probe of wrapper.findAll('.presence-slot__probe')) {
        Object.defineProperty(probe.element, 'offsetWidth', { configurable: true, value: widthOf(probe.text()) })
      }
      callbacks.forEach((callback) => callback())
      await frame()
      const resize = async (width: number): Promise<void> => {
        Object.defineProperty(wrapper.get('.presence-slot').element, 'clientWidth', { configurable: true, value: width })
        callbacks.forEach((callback) => callback())
        await frame()
      }
      return Object.assign(wrapper, { resize })
    }

    const frame = async (): Promise<void> => {
      await new Promise((resolve) => requestAnimationFrame(resolve))
      await nextTick()
    }
    const charWidth = (text: string): number => text.length * 10

    it('shows the names that fit and the number of the others', async () => {
      const wrapper = await fitted(['jonas.weber', 'li', 'mara'], 200, charWidth)
      expect(wrapper.get('.presence-status__names').text()).toBe('jonas.weber, li')
      expect(wrapper.get('.presence-status__more').text()).toBe('+1')
      expect(wrapper.get('.presence-status').classes()).not.toContain('presence-status--compact')
      expect(wrapper.get('.presence-status').attributes('aria-label')).toBe('jonas.weber, li +1 – Also being edited by jonas.weber, li, and mara')
    })

    it('cuts the first name rather than hiding it while a few of its letters fit', async () => {
      const wrapper = await fitted(['maximiliane.hohenberg', 'konstantin'], 90, charWidth)
      expect(wrapper.get('.presence-status__names').text()).toBe('maximiliane.hohenberg')
      expect(wrapper.get('.presence-status__more').text()).toBe('+1')
      expect(wrapper.get('.presence-status').classes()).not.toContain('presence-status--compact')
    })

    it('shows only how many people there are once not even the start of the first name fits, and grows back with room', async () => {
      const wrapper = await fitted(['jonas.weber', 'mara'], 40, charWidth)
      expect(wrapper.get('.presence-status').classes()).toContain('presence-status--compact')
      expect(wrapper.get('.presence-status__count').text()).toBe('2')
      expect(wrapper.get('.presence-status').attributes('aria-label')).toBe('2 – Also being edited by jonas.weber and mara')
      expect(wrapper.find('.presence-status__line').exists()).toBe(false)
      expect(wrapper.find('.presence-status__icon').exists()).toBe(true)

      await wrapper.resize(300)
      expect(wrapper.get('.presence-status').classes()).not.toContain('presence-status--compact')
      expect(wrapper.get('.presence-status__names').text()).toBe('jonas.weber, mara')
      expect(wrapper.find('.presence-status__more').exists()).toBe(false)
    })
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
