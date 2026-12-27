import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import MediaUndoNotice from './MediaUndoNotice.vue'

describe('MediaUndoNotice', () => {
  it.each([
    ['info', 'info'],
    ['success', 'circle-check'],
    ['warning', 'triangle-alert'],
    ['error', 'circle-x'],
  ] as const)('marks a %s notice with its own icon, hidden from assistive technology', async (type, icon) => {
    const wrapper = await mountSuspended(MediaUndoNotice, { props: { notice: { type, message: 'Text' } } })
    const glyph = wrapper.get('.media-undo__icon')
    expect(glyph.attributes('data-icon')).toBe(icon)
    expect(glyph.attributes('aria-hidden')).toBe('true')
    wrapper.unmount()
  })

  it('shows no icon while there is nothing to say', async () => {
    const wrapper = await mountSuspended(MediaUndoNotice, { props: { notice: null } })
    expect(wrapper.find('.media-undo__icon').exists()).toBe(false)
    wrapper.unmount()
  })
})

describe('MediaUndoNotice with the text of the server', () => {
  it('does not announce the whole notice again while the fold is used', async () => {
    const notice = {
      type: 'error' as const,
      message: { message: 'Not moved.', technical: [{ text: 'raw', server: true }], unworded: 'all' as const },
    }
    const wrapper = await mountSuspended(MediaUndoNotice, { props: { notice }, attachTo: document.body })

    await wrapper.get('summary').trigger('focusin')
    expect(wrapper.get('[role="status"]').attributes('aria-live')).toBe('off')

    await wrapper.setProps({ notice: { type: 'info' as const, message: 'Moved.' } })
    expect(wrapper.get('[role="status"]').attributes('aria-live')).toBe('polite')
    wrapper.unmount()
  })
})
