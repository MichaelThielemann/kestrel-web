import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { en } from '#kestrel-admin/i18n/en'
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
  beforeEach(() => {
    document.body.innerHTML = ''
  })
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

    it('stays open and keeps the focus in the input when a suggestion is pressed', async () => {
      const wrapper = await mountBar()
      await startEditing()

      const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
      q('.media-pathbar__suggestion')?.dispatchEvent(press)
      await nextTick()

      expect(press.defaultPrevented).toBe(true)
      expect(input()).not.toBeNull()
      expect(document.activeElement).toBe(input())
      wrapper.unmount()
    })

    it('returns focus to the edit button when Escape is pressed with an active suggestion', async () => {
      const wrapper = await mountBar()
      await startEditing()
      key(input(), 'ArrowDown')
      await nextTick()

      key(input(), 'Escape')
      await nextTick()
      await nextTick()

      expect(input()).toBeNull()
      expect(wrapper.emitted('navigate')).toBeUndefined()
      expect(document.activeElement).toBe(editButton())
      wrapper.unmount()
    })
  })

  describe('Escape', () => {
    const onWindowKey = vi.fn()
    beforeEach(() => window.addEventListener('keydown', onWindowKey))
    afterEach(() => {
      window.removeEventListener('keydown', onWindowKey)
      onWindowKey.mockClear()
    })

    it('does not reach listeners outside the path bar', async () => {
      const wrapper = await mountBar()
      await startEditing()

      key(input(), 'Escape')
      await nextTick()

      expect(onWindowKey).not.toHaveBeenCalled()
      wrapper.unmount()
    })

    it('does not reach them with an active suggestion either', async () => {
      const wrapper = await mountBar()
      await startEditing()
      key(input(), 'ArrowDown')
      await nextTick()
      onWindowKey.mockClear()

      key(input(), 'Escape')
      await nextTick()

      expect(onWindowKey).not.toHaveBeenCalled()
      wrapper.unmount()
    })
  })
})

describe('MediaPathBar combobox', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => vi.restoreAllMocks())

  const options = () => Array.from(document.body.querySelectorAll<HTMLElement>('[role="option"]'))
  const type = async (value: string) => {
    input()!.value = value
    input()!.dispatchEvent(new Event('input', { bubbles: true }))
    await nextTick()
  }

  it('exposes the input as a collapsed-or-expanded list combobox that controls the listbox', async () => {
    const wrapper = await mountBar(['photos', 'press', 'video'])
    await startEditing()

    expect(input()?.getAttribute('role')).toBe('combobox')
    expect(input()?.getAttribute('aria-autocomplete')).toBe('list')
    expect(input()?.getAttribute('aria-expanded')).toBe('true')
    const list = q('[role="listbox"]')
    expect(list?.id).not.toBe('')
    expect(input()?.getAttribute('aria-controls')).toBe(list?.id)
    expect(list?.getAttribute('aria-label')).toBe(en['mediaPath.suggestionsLabel'])
    expect(options().map((o) => o.textContent)).toEqual(['/photos/', '/press/', '/video/'])
    expect(options().every((o) => o.getAttribute('aria-selected') === 'false')).toBe(true)
    expect(input()?.hasAttribute('aria-activedescendant')).toBe(false)
    wrapper.unmount()
  })

  it('collapses and drops aria-controls when nothing matches', async () => {
    const wrapper = await mountBar()
    await startEditing()

    await type('/zzz')

    expect(q('[role="listbox"]')).toBeNull()
    expect(input()?.getAttribute('aria-expanded')).toBe('false')
    expect(input()?.hasAttribute('aria-controls')).toBe(false)
    wrapper.unmount()
  })

  it('shows and announces that no folder matches', async () => {
    const wrapper = await mountBar()
    await startEditing()

    await type('/zzz')

    expect(q('[data-test="path-no-match"]')?.textContent).toBe(en['mediaPath.noMatch'])
    expect(q('.media-pathbar__live')?.textContent).toBe(en['mediaPath.noMatch'])
    wrapper.unmount()
  })

  it('marks the typed part of each suggestion and shows the active one as a keyboard focus only after an arrow key', async () => {
    const wrapper = await mountBar(['photos', 'press', 'video'])
    await startEditing()
    await type('/ph')

    expect(q('[role="option"] mark')?.textContent).toBe('ph')
    expect(q('[role="listbox"]')?.classList.contains('is-keyboard')).toBe(false)
    key(input(), 'ArrowDown')
    await nextTick()
    expect(q('[role="listbox"]')?.classList.contains('is-keyboard')).toBe(true)
    expect(options()[0]?.hasAttribute('data-active')).toBe(true)
    wrapper.unmount()
  })

  it('announces how many suggestions there are', async () => {
    const wrapper = await mountBar(['photos', 'press', 'video'])
    await startEditing()
    expect(q('.media-pathbar__live')?.textContent).toBe(en['mediaPath.suggestionCount'].replace('{n}', '3'))

    await type('/ph')
    expect(q('.media-pathbar__live')?.textContent).toBe(en['mediaPath.suggestionCount_one'])
    wrapper.unmount()
  })

  it('moves the active suggestion with the arrow keys, keeps the focus in the input and wraps around', async () => {
    const wrapper = await mountBar(['photos', 'press', 'video'])
    await startEditing()

    const down = key(input(), 'ArrowDown')
    await nextTick()
    expect(down.defaultPrevented).toBe(true)
    expect(options()[0]?.getAttribute('aria-selected')).toBe('true')
    expect(input()?.getAttribute('aria-activedescendant')).toBe(options()[0]?.id)

    key(input(), 'ArrowDown')
    await nextTick()
    expect(input()?.getAttribute('aria-activedescendant')).toBe(options()[1]?.id)

    key(input(), 'ArrowUp')
    key(input(), 'ArrowUp')
    await nextTick()
    expect(input()?.getAttribute('aria-activedescendant')).toBe(options()[2]?.id)

    key(input(), 'ArrowDown')
    await nextTick()
    expect(input()?.getAttribute('aria-activedescendant')).toBe(options()[0]?.id)
    expect(document.activeElement).toBe(input())
    wrapper.unmount()
  })

  it('takes the active suggestion on Enter and returns the focus to the edit button', async () => {
    const wrapper = await mountBar(['photos', 'press', 'video'])
    await startEditing()
    key(input(), 'ArrowDown')
    key(input(), 'ArrowDown')
    await nextTick()

    key(input(), 'Enter')
    await nextTick()
    await nextTick()

    expect(wrapper.emitted('navigate')).toEqual([['press']])
    expect(document.activeElement).toBe(editButton())
    wrapper.unmount()
  })

  it('takes the typed path on Enter when no suggestion is active, and forgets the active one when the text changes', async () => {
    const wrapper = await mountBar(['photos', 'press'])
    await startEditing()
    key(input(), 'ArrowDown')
    await nextTick()

    await type('/new/place')
    expect(input()?.hasAttribute('aria-activedescendant')).toBe(false)
    key(input(), 'Enter')
    await nextTick()

    expect(wrapper.emitted('navigate')).toEqual([['new/place']])
    wrapper.unmount()
  })
})

describe('MediaPathBar in a deep folder', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('keeps the top level and the current folder and puts the levels between into a menu', async () => {
    const wrapper = await mountSuspended(MediaPathBar, {
      props: { folder: 'a/b/c/d', folders: [] },
      attachTo: document.body,
    })
    const names = () => wrapper.findAll('.media-pathbar__seg').map((seg) => seg.text())
    expect(names()).toEqual([en['media.topLevel'], 'd'])

    const more = wrapper.get(`[aria-label="${en['mediaPath.middleAriaLabel']}"]`)
    await more.trigger('keydown', { key: 'Enter' })
    await vi.waitFor(() => expect(document.body.querySelectorAll('[role="menuitem"]')).toHaveLength(3))
    const items = [...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')]
    expect(items.map((item) => item.textContent?.trim())).toEqual(['a', 'b', 'c'])

    items[1]?.click()
    await vi.waitFor(() => expect(wrapper.emitted('navigate')).toEqual([['a/b']]))
    wrapper.unmount()
  })

  it('shows every level of a path two folders deep', async () => {
    const wrapper = await mountSuspended(MediaPathBar, { props: { folder: 'a/b', folders: [] } })
    expect(wrapper.findAll('.media-pathbar__seg').map((seg) => seg.text())).toEqual([en['media.topLevel'], 'a', 'b'])
    expect(wrapper.find(`[aria-label="${en['mediaPath.middleAriaLabel']}"]`).exists()).toBe(false)
    wrapper.unmount()
  })
})
