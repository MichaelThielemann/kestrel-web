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
