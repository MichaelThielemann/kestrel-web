import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import EditHistoryButtons from './EditHistoryButtons.vue'

async function mountButtons(props: { saving?: boolean; canUndo?: boolean; canRedo?: boolean } = {}) {
  const wrapper = await mountSuspended(EditHistoryButtons, {
    props: { saving: false, canUndo: true, canRedo: true, ...props },
    attachTo: document.body,
  })
  onTestFinished(() => wrapper.unmount())
  return wrapper
}

describe('EditHistoryButtons', () => {
  it('names the keyboard shortcuts of undo and redo for assistive technology', async () => {
    const wrapper = await mountButtons()
    expect(wrapper.get(`[aria-label="${en['history.undo']}"]`).attributes('aria-keyshortcuts')).toBe('Control+Z Meta+Z')
    expect(wrapper.get(`[aria-label="${en['history.redo']}"]`).attributes('aria-keyshortcuts')).toBe(
      'Control+Y Meta+Y Control+Shift+Z Meta+Shift+Z',
    )
  })

  it('shows the shortcut in the tooltip of a focused button', async () => {
    const wrapper = await mountButtons()
    wrapper.get<HTMLButtonElement>(`[aria-label="${en['history.undo']}"]`).element.focus()
    await vi.waitFor(() =>
      expect(document.querySelector('.ui-tooltip')?.textContent).toContain(
        `${en['history.undo']} ${en['history.keyUndo']}`,
      ),
    )
  })

  it('disables undo and redo while saving or with nothing to take back', async () => {
    const saving = await mountButtons({ saving: true })
    expect(saving.get(`[aria-label="${en['history.undo']}"]`).attributes('disabled')).toBeDefined()
    expect(saving.get(`[aria-label="${en['history.redo']}"]`).attributes('disabled')).toBeDefined()
    const empty = await mountButtons({ canUndo: false, canRedo: true })
    expect(empty.get(`[aria-label="${en['history.undo']}"]`).attributes('disabled')).toBeDefined()
    expect(empty.get(`[aria-label="${en['history.redo']}"]`).attributes('disabled')).toBeUndefined()
  })
})
