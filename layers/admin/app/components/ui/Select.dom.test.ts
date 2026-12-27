import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import Select from './Select.vue'

const options = [
  { label: 'Pages', value: 'pages' },
  { label: 'Posts', value: 'posts' },
  { label: 'Products', value: 'products' },
  { label: 'Settings', value: 'settings' },
]

afterEach(() => {
  document.body.innerHTML = ''
})

async function mountSelect(modelValue: string | null, extra: Record<string, unknown> = {}) {
  const wrapper = await mountSuspended(Select, {
    props: { modelValue, options, placeholder: 'Choose a collection…', 'aria-label': 'Collection', ...extra },
    attachTo: document.body,
  })
  const trigger = wrapper.get('[role="combobox"]')
  return { wrapper, trigger }
}

const optionEls = () => [...document.body.querySelectorAll<HTMLElement>('[role="option"]')]
const labels = () => optionEls().map((el) => el.textContent?.trim())
const listbox = () => document.body.querySelector('[role="listbox"]')
const active = () => document.activeElement?.textContent?.trim()

async function press(target: Element | null, key: string, init: KeyboardEventInit = {}) {
  target?.dispatchEvent(
    new KeyboardEvent('keydown', { key, code: key === ' ' ? 'Space' : key, bubbles: true, cancelable: true, ...init }),
  )
  await nextTick()
}

async function openWithKeyboard(trigger: Element) {
  await press(trigger, 'ArrowDown')
  await vi.waitFor(() => expect(listbox()).not.toBeNull())
  await vi.waitFor(() => expect(optionEls().some((el) => el === document.activeElement)).toBe(true))
}

describe('UiSelect trigger', () => {
  it('draws no native select and exposes a combobox that offers a listbox', async () => {
    const { wrapper, trigger } = await mountSelect('posts')
    expect(wrapper.find('select').exists()).toBe(false)
    expect(trigger.attributes('aria-haspopup')).toBe('listbox')
    expect(trigger.attributes('aria-expanded')).toBe('false')
    expect(trigger.attributes('aria-label')).toBe('Collection')
    wrapper.unmount()
  })

  it('shows the placeholder for a null model and for an empty string model', async () => {
    for (const value of [null, '']) {
      const { wrapper, trigger } = await mountSelect(value)
      expect(trigger.text()).toBe('Choose a collection…')
      expect(trigger.classes()).toContain('ui-select__field--placeholder')
      wrapper.unmount()
    }
  })

  it('shows the label of the option that matches the model, unmuted', async () => {
    const { wrapper, trigger } = await mountSelect('posts')
    expect(trigger.text()).toBe('Posts')
    expect(trigger.classes()).not.toContain('ui-select__field--placeholder')
    expect(trigger.attributes('title')).toBeUndefined()
    wrapper.unmount()
  })

  it('shows the placeholder while the option with the empty value is chosen, and the label of that option without one', async () => {
    const withBlank = [{ label: '—', value: '' }, ...options]
    const { wrapper, trigger } = await mountSelect('', { options: withBlank })
    expect(trigger.text()).toBe('Choose a collection…')
    expect(trigger.classes()).toContain('ui-select__field--placeholder')
    wrapper.unmount()
    const plain = await mountSelect('', {
      options: [{ label: 'Standard', value: '' }, ...options],
      placeholder: undefined,
    })
    expect(plain.trigger.text()).toBe('Standard')
    expect(plain.trigger.classes()).not.toContain('ui-select__field--placeholder')
    plain.wrapper.unmount()
  })

  it('moves the field attributes of a form field onto the trigger', async () => {
    const { wrapper, trigger } = await mountSelect(null, {
      id: 'f1',
      'aria-describedby': 'f1-hint',
      'aria-invalid': 'true',
      required: true,
      'data-test': 'pick',
    })
    expect(trigger.attributes('id')).toBe('f1')
    expect(trigger.attributes('aria-describedby')).toBe('f1-hint')
    expect(trigger.attributes('aria-invalid')).toBe('true')
    expect(trigger.attributes('aria-required')).toBe('true')
    expect(trigger.attributes('data-test')).toBe('pick')
    wrapper.unmount()
  })

  it('does not open while disabled', async () => {
    const { wrapper, trigger } = await mountSelect('pages', { disabled: true })
    await press(trigger.element, 'ArrowDown')
    expect(listbox()).toBeNull()
    expect(trigger.attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })
})

describe('UiSelect keyboard, the same as a native select', () => {
  it('opens with the arrow keys, Enter and Space and lists every option with the chosen one marked', async () => {
    for (const key of ['ArrowDown', 'ArrowUp', 'Enter', ' ']) {
      const { wrapper, trigger } = await mountSelect('posts')
      await press(trigger.element, key)
      await vi.waitFor(() => expect(listbox()).not.toBeNull())
      expect(labels()).toEqual(['Pages', 'Posts', 'Products', 'Settings'])
      expect(optionEls().map((el) => el.getAttribute('aria-selected'))).toEqual(['false', 'true', 'false', 'false'])
      wrapper.unmount()
      document.body.innerHTML = ''
    }
  })

  it('starts on the chosen option and moves with the arrow keys, Home and End', async () => {
    const { wrapper, trigger } = await mountSelect('posts')
    await openWithKeyboard(trigger.element)
    expect(active()).toBe('Posts')
    await press(document.activeElement, 'ArrowDown')
    await vi.waitFor(() => expect(active()).toBe('Products'))
    await press(document.activeElement, 'ArrowUp')
    await vi.waitFor(() => expect(active()).toBe('Posts'))
    await press(document.activeElement, 'End')
    await vi.waitFor(() => expect(active()).toBe('Settings'))
    await press(document.activeElement, 'Home')
    await vi.waitFor(() => expect(active()).toBe('Pages'))
    wrapper.unmount()
  })

  it('jumps to the option that starts with the typed text', async () => {
    const { wrapper, trigger } = await mountSelect('pages')
    await openWithKeyboard(trigger.element)
    await press(document.activeElement, 's')
    await vi.waitFor(() => expect(active()).toBe('Settings'))
    wrapper.unmount()
    document.body.innerHTML = ''
    const second = await mountSelect('pages')
    await openWithKeyboard(second.trigger.element)
    await press(document.activeElement, 'p')
    await press(document.activeElement, 'o')
    await vi.waitFor(() => expect(active()).toBe('Posts'))
    second.wrapper.unmount()
  })

  it('chooses the highlighted option with Enter and closes with the new value', async () => {
    const { wrapper, trigger } = await mountSelect('pages')
    await openWithKeyboard(trigger.element)
    await press(document.activeElement, 'ArrowDown')
    await vi.waitFor(() => expect(active()).toBe('Posts'))
    await press(document.activeElement, 'Enter')
    await vi.waitFor(() => expect(wrapper.emitted('update:modelValue')).toEqual([['posts']]))
    await vi.waitFor(() => expect(listbox()).toBeNull())
    wrapper.unmount()
  })

  it('chooses the highlighted option with Space', async () => {
    const { wrapper, trigger } = await mountSelect('pages')
    await openWithKeyboard(trigger.element)
    await press(document.activeElement, 'End')
    await vi.waitFor(() => expect(active()).toBe('Settings'))
    await press(document.activeElement, ' ')
    await vi.waitFor(() => expect(wrapper.emitted('update:modelValue')).toEqual([['settings']]))
    wrapper.unmount()
  })

  it('closes with Escape, keeps the value and returns the focus to the field', async () => {
    const { wrapper, trigger } = await mountSelect('pages')
    if (trigger.element instanceof HTMLElement) trigger.element.focus()
    await openWithKeyboard(trigger.element)
    await press(document.activeElement, 'ArrowDown')
    await press(document.activeElement, 'Escape')
    await vi.waitFor(() => expect(listbox()).toBeNull())
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    await vi.waitFor(() => expect(document.activeElement).toBe(trigger.element))
    wrapper.unmount()
  })

  it('commits the highlighted option on Tab and moves the focus on to the next control', async () => {
    const next = document.createElement('button')
    next.textContent = 'next'
    const { wrapper, trigger } = await mountSelect('pages')
    wrapper.get('.ui-select').element.after(next)
    await openWithKeyboard(trigger.element)
    await press(document.activeElement, 'ArrowDown')
    await vi.waitFor(() => expect(active()).toBe('Posts'))
    await press(document.activeElement, 'Tab')
    await vi.waitFor(() => expect(wrapper.emitted('update:modelValue')).toEqual([['posts']]))
    await vi.waitFor(() => expect(document.activeElement).toBe(next))
    wrapper.unmount()
  })

  it('commits on Shift+Tab and moves the focus back', async () => {
    const before = document.createElement('button')
    before.textContent = 'before'
    const { wrapper, trigger } = await mountSelect('pages')
    wrapper.get('.ui-select').element.before(before)
    await openWithKeyboard(trigger.element)
    await press(document.activeElement, 'End')
    await vi.waitFor(() => expect(active()).toBe('Settings'))
    await press(document.activeElement, 'Tab', { shiftKey: true })
    await vi.waitFor(() => expect(wrapper.emitted('update:modelValue')).toEqual([['settings']]))
    await vi.waitFor(() => expect(document.activeElement).toBe(before))
    wrapper.unmount()
  })

  it('chooses with the pointer and reports the plain option value', async () => {
    const { wrapper, trigger } = await mountSelect('pages')
    await openWithKeyboard(trigger.element)
    const target = optionEls().find((el) => el.textContent?.includes('Products'))
    document.body.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, cancelable: true }))
    target?.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, cancelable: true, button: 0 }))
    await vi.waitFor(() => expect(wrapper.emitted('update:modelValue')).toEqual([['products']]))
    wrapper.unmount()
  })

  it('reports the empty string for the option with the empty value', async () => {
    const withBlank = [{ label: '—', value: '' }, ...options]
    const { wrapper, trigger } = await mountSelect('pages', { options: withBlank })
    await openWithKeyboard(trigger.element)
    await press(document.activeElement, 'Home')
    await vi.waitFor(() => expect(active()).toBe('—'))
    await press(document.activeElement, 'Enter')
    await vi.waitFor(() => expect(wrapper.emitted('update:modelValue')).toEqual([['']]))
    wrapper.unmount()
  })
})

describe('KestrelUiSelect ring on the highlighted option', () => {
  const content = () => document.body.querySelector('.ui-select__content')

  it('shows for a list opened with the keyboard and goes away when the pointer moves', async () => {
    const { trigger } = await mountSelect('posts')
    await openWithKeyboard(trigger.element)
    expect(content()?.classList.contains('is-keyboard')).toBe(true)
    content()?.dispatchEvent(new Event('pointermove', { bubbles: true }))
    await nextTick()
    expect(content()?.classList.contains('is-keyboard')).toBe(false)
  })
})
