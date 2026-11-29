import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import MediaPathBar from './MediaPathBar.vue'

const q = <T extends Element = HTMLElement>(selector: string) => document.body.querySelector<T>(selector)
const editButton = () => q<HTMLButtonElement>('[data-test="path-edit"]')
const input = () => q<HTMLInputElement>('.media-pathbar__editor input')
function key(el: Element | null, name: string): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })
  el?.dispatchEvent(event)
  return event
}

async function mountBar(folders: string[] = ['photos', 'press']) {
  const wrapper = await mountSuspended(MediaPathBar, { props: { folder: '', folders }, attachTo: document.body })
  await nextTick()
  return wrapper
}

async function startEditing() {
  editButton()?.click()
  await nextTick()
  await nextTick()
}

describe('MediaPathBar focus', () => {
  beforeEach(() => { document.body.innerHTML = '' })
  afterEach(() => vi.restoreAllMocks())

  it('moves focus into the path input when editing starts', async () => {
    const wrapper = await mountBar()
    editButton()?.focus()

    await startEditing()

    expect(input()).not.toBeNull()
    expect(document.activeElement).toBe(input())
    wrapper.unmount()
  })

  it('returns focus to the edit button after Enter', async () => {
    const wrapper = await mountBar()
    await startEditing()
    input()!.value = 'photos'
    input()!.dispatchEvent(new Event('input', { bubbles: true }))
    await nextTick()

    const enter = key(input(), 'Enter')
    await nextTick()
    await nextTick()

    expect(wrapper.emitted('navigate')).toEqual([['photos']])
    expect(input()).toBeNull()
    expect(document.activeElement).toBe(editButton())
    expect(enter.defaultPrevented).toBe(true)
    wrapper.unmount()
  })

  it('returns focus to the edit button after Escape without navigating', async () => {
    const wrapper = await mountBar()
    await startEditing()

    key(input(), 'Escape')
    await nextTick()
    await nextTick()

    expect(wrapper.emitted('navigate')).toBeUndefined()
    expect(input()).toBeNull()
    expect(document.activeElement).toBe(editButton())
    wrapper.unmount()
  })

  it('returns focus to the edit button after a suggestion is clicked', async () => {
    const wrapper = await mountBar()
    await startEditing()

    q<HTMLButtonElement>('.media-pathbar__suggestion')?.click()
    await nextTick()
    await nextTick()

    expect(wrapper.emitted('navigate')).toEqual([['photos']])
    expect(document.activeElement).toBe(editButton())
    wrapper.unmount()
  })

  describe('leaving the editor', () => {
    it('closes it without taking focus back when focus moves outside', async () => {
      vi.spyOn(document, 'hasFocus').mockReturnValue(true)
      const outside = document.createElement('button')
      document.body.append(outside)
      const wrapper = await mountBar()
      await startEditing()

      outside.focus()
      await nextTick()
      await nextTick()

      expect(input()).toBeNull()
      expect(wrapper.emitted('navigate')).toBeUndefined()
      expect(document.activeElement).toBe(outside)
      wrapper.unmount()
    })

    it('stays open when the whole window loses focus', async () => {
      vi.spyOn(document, 'hasFocus').mockReturnValue(false)
      const wrapper = await mountBar()
      await startEditing()

      input()?.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: null }))
      await nextTick()

      expect(input()).not.toBeNull()
      wrapper.unmount()
    })

    it('stays open while focus moves between the input and a suggestion', async () => {
      const wrapper = await mountBar()
      await startEditing()

      q<HTMLButtonElement>('.media-pathbar__suggestion')?.focus()
      await nextTick()
      expect(input()).not.toBeNull()

      input()?.focus()
      await nextTick()
      expect(input()).not.toBeNull()
      wrapper.unmount()
    })

    it('returns focus to the edit button when Escape is pressed on a focused suggestion', async () => {
      const wrapper = await mountBar()
      await startEditing()
      const suggestion = q<HTMLButtonElement>('.media-pathbar__suggestion')
      suggestion?.focus()

      key(suggestion, 'Escape')
      await nextTick()
      await nextTick()

      expect(input()).toBeNull()
      expect(document.activeElement).toBe(editButton())
      wrapper.unmount()
    })
  })

  describe('Escape', () => {
    const onWindowKey = vi.fn()
    beforeEach(() => window.addEventListener('keydown', onWindowKey))
    afterEach(() => { window.removeEventListener('keydown', onWindowKey); onWindowKey.mockClear() })

    it('does not reach listeners outside the path bar', async () => {
      const wrapper = await mountBar()
      await startEditing()

      key(input(), 'Escape')
      await nextTick()

      expect(onWindowKey).not.toHaveBeenCalled()
      wrapper.unmount()
    })

    it('does not reach them from a focused suggestion either', async () => {
      const wrapper = await mountBar()
      await startEditing()

      key(q('.media-pathbar__suggestion'), 'Escape')
      await nextTick()

      expect(onWindowKey).not.toHaveBeenCalled()
      wrapper.unmount()
    })
  })
})
