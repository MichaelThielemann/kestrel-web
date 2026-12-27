import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { nextTick } from 'vue'
import { useToast } from '../../composables/useToast'
import Toasts from './Toasts.vue'

describe('Toasts', () => {
  afterEach(() => {
    useToast().clear()
    vi.useRealTimers()
  })

  it('renders an info toast with the info variant, in the polite live region', async () => {
    useToast().info('Die Seite wurde gespeichert; die Veröffentlichung läuft noch.')
    const wrapper = await mountSuspended(Toasts, { attachTo: document.body })

    const info = document.body.querySelector('.ui-toast--info')
    expect(info?.textContent).toContain('Die Seite wurde gespeichert; die Veröffentlichung läuft noch.')
    expect(document.body.querySelector('.ui-toast--error')).toBeNull()
    expect(document.body.querySelector('[role="status"]')?.textContent).toContain('Die Seite wurde gespeichert')
    wrapper.unmount()
  })

  it('renders a warning toast with the warning variant, in the assertive live region', async () => {
    useToast().warning('You do not have permission for this.')
    const wrapper = await mountSuspended(Toasts, { attachTo: document.body })

    expect(document.body.querySelector('.ui-toast--warning')?.textContent).toContain(
      'You do not have permission for this.',
    )
    expect(document.body.querySelector('[role="alert"]')?.textContent).toContain('You do not have permission for this.')
    expect(document.body.querySelector('[role="status"]')?.textContent).not.toContain(
      'You do not have permission for this.',
    )
    wrapper.unmount()
  })

  it('tells the polite live region that a toast carries an action', async () => {
    const wrapper = await mountSuspended(Toasts, { attachTo: document.body })
    useToast().push('success', '2 items moved to the trash', {
      timeout: 8000,
      action: { label: 'Undo', run: () => {} },
    })
    await nextTick()

    expect(document.body.querySelector('.ui-toasts__live[role="status"]')?.textContent?.trim()).toBe(
      '2 items moved to the trash. Undo available in the notifications.',
    )
    wrapper.unmount()
  })

  it('renders the action as a button that runs it and dismisses the toast', async () => {
    const run = vi.fn()
    const wrapper = await mountSuspended(Toasts, { attachTo: document.body })
    useToast().push('success', '2 items moved to the trash', { timeout: 8000, action: { label: 'Undo', run } })
    await nextTick()

    const action = document.body.querySelector<HTMLButtonElement>('.ui-toast__action')
    expect(action?.textContent?.trim()).toBe('Undo')
    expect(action?.tagName).toBe('BUTTON')
    action?.click()
    await nextTick()

    expect(run).toHaveBeenCalledTimes(1)
    expect(useToast().items).toEqual([])
    wrapper.unmount()
  })

  it('hands focus back to where it came from when its action or its close button dismisses the focused toast', async () => {
    const wrapper = await mountSuspended(Toasts, { attachTo: document.body })
    const origin = document.createElement('button')
    document.body.append(origin)
    onTestFinished(() => origin.remove())

    for (const control of ['.ui-toast__action', '.ui-toast__close']) {
      useToast().push('success', 'Moved', { timeout: 8000, action: { label: 'Undo', run: () => {} } })
      await nextTick()
      origin.focus()
      const button = document.body.querySelector<HTMLButtonElement>(control)
      button?.focus()
      expect(document.activeElement).toBe(button)
      button?.click()
      await nextTick()
      expect(document.activeElement).toBe(origin)
    }
    wrapper.unmount()
  })

  it('moves focus to the main region when the element it came from is gone', async () => {
    const wrapper = await mountSuspended(Toasts, { attachTo: document.body })
    const main = document.createElement('main')
    main.tabIndex = -1
    const origin = document.createElement('button')
    document.body.append(main, origin)
    onTestFinished(() => main.remove())

    useToast().push('success', 'Moved', {
      timeout: 8000,
      action: {
        label: 'Undo',
        run: () => {
          origin.remove()
        },
      },
    })
    await nextTick()
    origin.focus()
    const action = document.body.querySelector<HTMLButtonElement>('.ui-toast__action')
    action?.focus()
    action?.click()
    await nextTick()

    expect(document.activeElement).toBe(main)
    wrapper.unmount()
  })

  it('keeps a toast whose action confirms itself, with the focus on the button, and announces it', async () => {
    const wrapper = await mountSuspended(Toasts, { attachTo: document.body })
    useToast().warningWithAction(
      'Not saved',
      { label: 'Copy input', done: 'Copied', run: () => Promise.resolve(null) },
      0,
    )
    await nextTick()
    const button = document.body.querySelector<HTMLButtonElement>('.ui-toast__action')
    const status = document.body.querySelector('.ui-toasts__live[role="status"]')
    expect(button?.textContent.trim()).toBe('Copy input')
    expect(status?.textContent.trim()).toBe('')
    button?.focus()
    button?.click()
    await vi.waitFor(() => {
      expect(button?.textContent.trim()).toBe('Copied')
    })
    expect(document.activeElement).toBe(button)
    expect(button?.querySelector('[data-icon="check"]')).not.toBeNull()
    expect(status?.textContent.trim()).toBe('Copied')
    expect(document.body.querySelector('.ui-toast')?.textContent).toContain('Not saved')

    document.body.querySelector<HTMLButtonElement>('.ui-toast__close')?.click()
    expect(useToast().items).toEqual([])
    wrapper.unmount()
  })

  it('keeps a toast open while the pointer rests on it or focus is inside it', async () => {
    vi.useFakeTimers()
    const wrapper = await mountSuspended(Toasts, { attachTo: document.body })
    useToast().push('success', 'Moved', { timeout: 1000, action: { label: 'Undo', run: () => {} } })
    await nextTick()
    const toast = document.body.querySelector<HTMLElement>('.ui-toast')
    if (!toast) throw new Error('expected a toast')

    toast.dispatchEvent(new MouseEvent('mouseenter'))
    vi.advanceTimersByTime(5000)
    expect(useToast().items).toHaveLength(1)

    toast
      .querySelector<HTMLButtonElement>('.ui-toast__action')
      ?.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    toast.dispatchEvent(new MouseEvent('mouseleave'))
    vi.advanceTimersByTime(5000)
    expect(useToast().items).toHaveLength(1)

    toast
      .querySelector<HTMLButtonElement>('.ui-toast__action')
      ?.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    vi.advanceTimersByTime(1000)
    expect(useToast().items).toEqual([])
    wrapper.unmount()
  })

  it('drops every toast and its timer when the host unmounts', async () => {
    vi.useFakeTimers()
    const wrapper = await mountSuspended(Toasts, { attachTo: document.body })
    useToast().info('Saved', 4000)
    wrapper.unmount()

    expect(useToast().items).toEqual([])
    expect(vi.getTimerCount()).toBe(0)
  })

  it.each([
    ['success', 'circle-check'],
    ['info', 'info'],
    ['warning', 'triangle-alert'],
    ['error', 'circle-x'],
  ] as const)('shows a %s toast with its own icon, hidden from assistive technology', async (type, icon) => {
    useToast().push(type, 'Message')
    const wrapper = await mountSuspended(Toasts, { attachTo: document.body })

    const glyph = document.body.querySelector(`.ui-toast--${type} .ui-toast__icon`)
    expect(glyph?.getAttribute('data-icon')).toBe(icon)
    expect(glyph?.getAttribute('aria-hidden')).toBe('true')
    wrapper.unmount()
  })

  it('stands above a dialog footer at the bottom of a narrow screen, so it never covers its buttons', async () => {
    const footer = document.createElement('footer')
    footer.className = 'ui-dialog__footer'
    const bottom = window.innerHeight
    footer.getBoundingClientRect = () => DOMRect.fromRect({ x: 0, y: bottom - 72, width: 390, height: 64 })
    document.body.append(footer)
    onTestFinished(() => footer.remove())
    const wrapper = await mountSuspended(Toasts, { attachTo: document.body })

    useToast().error('Unexpected error.')
    await nextTick()

    expect(document.body.querySelector<HTMLElement>('.ui-toasts')?.style.getPropertyValue('--ui-toasts-lift')).toBe(
      '72px',
    )
    wrapper.unmount()
  })

  it('stands above a bar marked to be kept clear at any width, and drops back once it is gone', async () => {
    const bar = document.createElement('div')
    bar.setAttribute('data-toast-clear', '')
    const bottom = window.innerHeight
    bar.getBoundingClientRect = () => DOMRect.fromRect({ x: 0, y: bottom - 56, width: 1440, height: 56 })
    document.body.append(bar)
    const wrapper = await mountSuspended(Toasts, { attachTo: document.body })

    useToast().success('Saved.')
    await nextTick()
    expect(document.body.querySelector<HTMLElement>('.ui-toasts')?.style.getPropertyValue('--ui-toasts-lift')).toBe(
      '56px',
    )

    bar.remove()
    useToast().success('Saved again.')
    await nextTick()
    expect(document.body.querySelector<HTMLElement>('.ui-toasts')?.style.getPropertyValue('--ui-toasts-lift')).toBe('')
    wrapper.unmount()
  })

  it('stands above bars on top of each other, and above one that appears while a toast shows', async () => {
    const bottom = window.innerHeight
    const bar = (top: number, height: number) => {
      const el = document.createElement('div')
      el.setAttribute('data-toast-clear', '')
      el.getBoundingClientRect = () => DOMRect.fromRect({ x: 0, y: bottom - top, width: 390, height })
      return el
    }
    const main = document.createElement('main')
    main.id = 'admin-main'
    main.append(bar(196, 56))
    document.body.append(main)
    onTestFinished(() => main.remove())
    const wrapper = await mountSuspended(Toasts, { attachTo: document.body })
    const lift = () =>
      document.body.querySelector<HTMLElement>('.ui-toasts')?.style.getPropertyValue('--ui-toasts-lift')

    useToast().success('Saved.')
    await nextTick()
    expect(lift()).toBe('')
    main.append(bar(140, 140))
    await vi.waitFor(() => expect(lift()).toBe('196px'))
    wrapper.unmount()
  })

  it('does not stand above a bar that a dialog covers, so it stays off the fields of the dialog', async () => {
    const page = document.createElement('div')
    page.setAttribute('aria-hidden', 'true')
    const bar = document.createElement('div')
    bar.setAttribute('data-toast-clear', '')
    const bottom = window.innerHeight
    bar.getBoundingClientRect = () => DOMRect.fromRect({ x: 0, y: bottom - 56, width: 390, height: 56 })
    page.append(bar)
    document.body.append(page)
    onTestFinished(() => page.remove())
    const wrapper = await mountSuspended(Toasts, { attachTo: document.body })

    useToast().success('Saved.')
    await nextTick()
    expect(document.body.querySelector<HTMLElement>('.ui-toasts')?.style.getPropertyValue('--ui-toasts-lift')).toBe('')
    wrapper.unmount()
  })

  it('measures the lift again when a dialog opens or closes while a toast shows', async () => {
    const wrapper = await mountSuspended(Toasts, { attachTo: document.body })
    useToast().success('Saved.')
    await nextTick()
    const lift = () =>
      document.body.querySelector<HTMLElement>('.ui-toasts')?.style.getPropertyValue('--ui-toasts-lift')
    expect(lift()).toBe('')

    const footer = document.createElement('footer')
    footer.className = 'ui-dialog__footer'
    const bottom = window.innerHeight
    footer.getBoundingClientRect = () => DOMRect.fromRect({ x: 0, y: bottom - 72, width: 390, height: 64 })
    document.body.append(footer)
    await vi.waitFor(() => expect(lift()).toBe('72px'))

    footer.remove()
    await vi.waitFor(() => expect(lift()).toBe(''))
    wrapper.unmount()
  })

  describe('on a phone', () => {
    const reserve = () => document.documentElement.style.getPropertyValue('--ui-toasts-reserve')

    function phone(room = 100): void {
      const media = vi.spyOn(window, 'matchMedia').mockImplementation((query: string): MediaQueryList => ({
        matches: query.includes('max-width: 40rem'),
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }))
      onTestFinished(() => media.mockRestore())
      const rect = HTMLElement.prototype.getBoundingClientRect
      HTMLElement.prototype.getBoundingClientRect = function toastRect() {
        return this.classList.contains('ui-toasts')
          ? DOMRect.fromRect({ x: 40, y: window.innerHeight - room, width: 300, height: room - 16 })
          : rect.call(this)
      }
      onTestFinished(() => {
        HTMLElement.prototype.getBoundingClientRect = rect
      })
    }

    it('keeps the toast area clear of the content for as long as a toast shows', async () => {
      phone()
      const wrapper = await mountSuspended(Toasts, { attachTo: document.body })
      expect(reserve()).toBe('')

      useToast().error('Please correct the marked fields.')
      await nextTick()
      expect(reserve()).toBe('100px')

      useToast().clear()
      await nextTick()
      expect(reserve()).toBe('100px')
      document.dispatchEvent(new Event('pointerdown'))
      expect(reserve()).toBe('')
      wrapper.unmount()
    })

    it('leaves the content the upper half of the screen, however high the stack is', async () => {
      phone(window.innerHeight)
      const wrapper = await mountSuspended(Toasts, { attachTo: document.body })
      useToast().error('Please correct the marked fields.')
      await nextTick()
      expect(reserve()).toBe(`${window.innerHeight / 2}px`)
      wrapper.unmount()
    })

    it('keeps the space when the toast leaves, so a reader at the end of the form sees nothing move, until the next scroll or key press', async () => {
      phone()
      const wrapper = await mountSuspended(Toasts, { attachTo: document.body })
      useToast().error('Please correct the marked fields.')
      await nextTick()
      useToast().clear()
      await nextTick()
      expect(reserve()).toBe('100px')
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }))
      expect(reserve()).toBe('')
      wrapper.unmount()
    })

    it('drops the reserve when the page unmounts the toasts, so no stale space is left', async () => {
      phone()
      const wrapper = await mountSuspended(Toasts, { attachTo: document.body })
      useToast().error('Please correct the marked fields.')
      await nextTick()
      expect(reserve()).toBe('100px')
      wrapper.unmount()
      expect(reserve()).toBe('')
    })

    it('leaves the content alone where the toast already stands above a bar that is kept clear', async () => {
      phone()
      const bar = document.createElement('div')
      bar.setAttribute('data-toast-clear', '')
      bar.getBoundingClientRect = () => DOMRect.fromRect({ x: 0, y: window.innerHeight - 56, width: 390, height: 56 })
      document.body.append(bar)
      onTestFinished(() => bar.remove())
      const wrapper = await mountSuspended(Toasts, { attachTo: document.body })

      useToast().success('Saved.')
      await nextTick()
      expect(reserve()).toBe('')
      expect(document.body.querySelector<HTMLElement>('.ui-toasts')?.style.getPropertyValue('--ui-toasts-lift')).toBe(
        '56px',
      )
      wrapper.unmount()
    })
  })

  describe('a stack that is higher than the screen', () => {
    async function stacked(): Promise<{ region: HTMLElement; revealed: (string | undefined)[]; done: () => void }> {
      const revealed: (string | undefined)[] = []
      const { scrollIntoView } = HTMLElement.prototype
      HTMLElement.prototype.scrollIntoView = function reveal() {
        revealed.push(this.querySelector('.ui-toast__msg')?.textContent.trim())
      }
      onTestFinished(() => {
        HTMLElement.prototype.scrollIntoView = scrollIntoView
      })
      const wrapper = await mountSuspended(Toasts, { attachTo: document.body })
      useToast().error('First', 0)
      useToast().error('Second', 0)
      await nextTick()
      const region = document.body.querySelector<HTMLElement>('.ui-toasts')
      if (!region) throw new Error('expected the stack')
      return { region, revealed, done: () => wrapper.unmount() }
    }

    it('goes to its newest toast', async () => {
      const { region, done } = await stacked()
      region.scrollTop = -300
      useToast().error('Third', 0)
      await nextTick()
      expect(region.scrollTop).toBe(0)
      done()
    })

    it('shows the whole toast a key moves the focus into, and keeps it in view when another comes', async () => {
      const { region, revealed, done } = await stacked()
      region.scrollTop = -300
      const close = region.querySelector<HTMLButtonElement>('.ui-toast__close')
      close?.focus()
      expect(revealed).toEqual(['First'])

      useToast().error('Third', 0)
      await nextTick()
      expect(revealed).toEqual(['First', 'First'])
      expect(region.scrollTop).toBe(-300)
      done()
    })
  })

  it('does not reserve space on a wide screen, where the toast covers no field', async () => {
    const wrapper = await mountSuspended(Toasts, { attachTo: document.body })
    useToast().error('Please correct the marked fields.')
    await nextTick()
    expect(document.documentElement.style.getPropertyValue('--ui-toasts-reserve')).toBe('')
    wrapper.unmount()
  })

  it('puts the action of a toast on a row of its own below the message', async () => {
    const wrapper = await mountSuspended(Toasts, { attachTo: document.body })
    useToast().push('warning', 'Saved elsewhere meanwhile.', { action: { label: 'Open entry', run: () => {} } })
    await nextTick()
    const toast = document.body.querySelector('.ui-toast--warning')
    expect(toast?.lastElementChild?.className).toBe('ui-toast__footer')
    expect(toast?.querySelector('.ui-toast__footer .ui-toast__action')?.textContent?.trim()).toBe('Open entry')
    wrapper.unmount()
  })

  it('does not speak the folded text of the server', async () => {
    await mountSuspended(Toasts)
    useToast().error({ message: 'Saving failed.', technical: [{ text: 'the store refuses every call', server: true }] })
    await nextTick()
    const spoken = [...document.querySelectorAll('.ui-toasts__live')].map((region) => region.textContent).join(' ')

    expect(spoken).toContain('Saving failed.')
    expect(spoken).not.toContain('the store refuses')
  })
})
