import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import Dialog from './Dialog.vue'

function escape() {
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
}

describe('Dialog hooks', () => {
  it('gives focus back to the pressed button once it is enabled again', async () => {
    const busy = ref(false)
    const Host = defineComponent({
      render: () =>
        h(
          Dialog,
          { open: true, title: 'Delete' },
          {
            footer: () => [
              h('button', { id: 'cancel' }, 'Cancel'),
              h('button', { id: 'go', disabled: busy.value }, 'Delete'),
            ],
          },
        ),
    })
    const wrapper = await mountSuspended(Host, { attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(document.getElementById('go')).toBeTruthy())
    const go = document.getElementById('go')
    go?.focus()
    go?.blur()
    busy.value = true
    await nextTick()
    expect(document.activeElement).not.toBe(go)
    busy.value = false
    await vi.waitFor(() => expect(document.activeElement).toBe(go))
  })

  it('holds focus on the dialog while the pressed button is disabled', async () => {
    const busy = ref(false)
    const Host = defineComponent({
      render: () =>
        h(
          Dialog,
          { open: true, title: 'Delete' },
          { footer: () => [h('button', { id: 'go', disabled: busy.value }, 'Delete')] },
        ),
    })
    const wrapper = await mountSuspended(Host, { attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(document.getElementById('go')).toBeTruthy())
    const go = document.getElementById('go')
    go?.focus()
    busy.value = true
    await vi.waitFor(() => expect(document.activeElement?.classList.contains('ui-dialog__content')).toBe(true))
    busy.value = false
    await vi.waitFor(() => expect(document.activeElement).toBe(go))
  })

  it('moves focus to a footer button when the pressed one is gone, but leaves a removed control of the body alone', async () => {
    const shown = ref({ body: true, footer: true })
    const Host = defineComponent({
      render: () =>
        h(
          Dialog,
          { open: true, title: 'Delete' },
          {
            default: () => (shown.value.body ? h('button', { id: 'suggest' }, 'Suggest') : null),
            footer: () => [
              h('button', { id: 'close' }, 'Close'),
              shown.value.footer ? h('button', { id: 'go' }, 'Delete') : null,
            ],
          },
        ),
    })
    const wrapper = await mountSuspended(Host, { attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(document.getElementById('go')).toBeTruthy())
    document.getElementById('suggest')?.focus()
    document.getElementById('suggest')?.blur()
    shown.value = { body: false, footer: true }
    await nextTick()
    await new Promise((done) => setTimeout(done, 0))
    expect(document.activeElement?.id ?? '').not.toBe('close')
    document.getElementById('go')?.focus()
    document.getElementById('go')?.blur()
    shown.value = { body: false, footer: false }
    await vi.waitFor(() => expect(document.activeElement?.id).toBe('close'))
  })

  it('lets the caller keep the dialog open on Escape, and closes on Escape when the caller does not object', async () => {
    let consume = true
    const open = ref(true)
    const Host = defineComponent({
      setup() {
        return () =>
          h(
            Dialog,
            {
              open: open.value,
              title: 'Picker',
              'onUpdate:open': (v: boolean) => {
                open.value = v
              },
              onEscapeKeyDown: (e: KeyboardEvent) => {
                if (consume) e.preventDefault()
              },
            },
            () => h('p', 'body'),
          )
      },
    })
    const wrapper = await mountSuspended(Host, { attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(document.body.querySelector('.ui-dialog__content')).toBeTruthy())

    escape()
    await nextTick()
    expect(open.value).toBe(true)

    consume = false
    escape()
    await vi.waitFor(() => expect(open.value).toBe(false))
  })

  it('ignores Escape and disables the close button while it is locked, and closes on Escape once unlocked', async () => {
    const open = ref(true)
    const locked = ref(true)
    const Host = defineComponent({
      setup() {
        return () =>
          h(
            Dialog,
            {
              open: open.value,
              title: 'Remove',
              locked: locked.value,
              'onUpdate:open': (v: boolean) => {
                open.value = v
              },
            },
            () => h('p', 'body'),
          )
      },
    })
    const wrapper = await mountSuspended(Host, { attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(document.body.querySelector('.ui-dialog__content')).toBeTruthy())

    const close = document.body.querySelector<HTMLButtonElement>('[data-test="dialog-close"]')
    expect(close?.disabled).toBe(true)
    escape()
    await nextTick()
    expect(open.value).toBe(true)

    locked.value = false
    await nextTick()
    expect(close?.disabled).toBe(false)
    escape()
    await vi.waitFor(() => expect(open.value).toBe(false))
  })

  it('lets the caller choose where focus starts', async () => {
    const Host = defineComponent({
      setup() {
        return () =>
          h(
            Dialog,
            {
              open: true,
              title: 'Delete',
              onOpenAutoFocus: (e: Event) => {
                e.preventDefault()
                document.getElementById('dialog-cancel')?.focus()
              },
            },
            {
              default: () => h('input', { id: 'dialog-first' }),
              footer: () => h('button', { id: 'dialog-cancel', type: 'button' }, 'Cancel'),
            },
          )
      },
    })
    const wrapper = await mountSuspended(Host, { attachTo: document.body })
    onTestFinished(() => wrapper.unmount())

    await vi.waitFor(() => expect(document.activeElement?.id).toBe('dialog-cancel'))
  })

  it('stays open on a press outside, but still closes on Escape, while it is persistent', async () => {
    const open = ref(true)
    const persistent = ref(true)
    const Host = defineComponent({
      setup() {
        return () =>
          h(
            Dialog,
            {
              open: open.value,
              persistent: persistent.value,
              title: 'Code',
              'onUpdate:open': (v: boolean) => {
                open.value = v
              },
            },
            () => h('p', 'body'),
          )
      },
    })
    const elsewhere = document.createElement('div')
    document.body.append(elsewhere)
    onTestFinished(() => elsewhere.remove())
    const wrapper = await mountSuspended(Host, { attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(document.body.querySelector('.ui-dialog__content')).toBeTruthy())
    await new Promise((resolve) => setTimeout(resolve, 10))

    elsewhere.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerType: 'mouse' }))
    await nextTick()
    expect(open.value).toBe(true)

    escape()
    await vi.waitFor(() => expect(open.value).toBe(false))
  })

  it('ignores the second click of the double click that opened it, when asked to, and closes on a later press outside', async () => {
    const open = ref(false)
    const Host = defineComponent({
      setup() {
        return () =>
          h(
            Dialog,
            {
              open: open.value,
              ignoreDoubleClick: true,
              title: 'Step',
              'onUpdate:open': (v: boolean) => {
                open.value = v
              },
            },
            () => h('p', 'body'),
          )
      },
    })
    const elsewhere = document.createElement('div')
    document.body.append(elsewhere)
    onTestFinished(() => elsewhere.remove())
    const wrapper = await mountSuspended(Host, { attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    const press = () =>
      elsewhere.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerType: 'mouse' }))

    open.value = true
    await vi.waitFor(() => expect(document.body.querySelector('.ui-dialog__content')).toBeTruthy())
    await new Promise((resolve) => setTimeout(resolve, 10))
    press()
    await nextTick()
    expect(open.value).toBe(true)

    await new Promise((resolve) => setTimeout(resolve, 550))
    press()
    await vi.waitFor(() => expect(open.value).toBe(false))
  })

  it('stays open when a toast is pressed, and closes on a press anywhere else outside', async () => {
    const open = ref(true)
    const Host = defineComponent({
      setup() {
        return () =>
          h(
            Dialog,
            {
              open: open.value,
              title: 'Picker',
              'onUpdate:open': (v: boolean) => {
                open.value = v
              },
            },
            () => h('p', 'body'),
          )
      },
    })
    const toasts = document.createElement('div')
    toasts.className = 'ui-toasts'
    toasts.innerHTML = '<div class="ui-toast"><button type="button">Undo</button></div>'
    const elsewhere = document.createElement('div')
    document.body.append(toasts, elsewhere)
    onTestFinished(() => {
      toasts.remove()
      elsewhere.remove()
    })
    const wrapper = await mountSuspended(Host, { attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(document.body.querySelector('.ui-dialog__content')).toBeTruthy())
    await new Promise((resolve) => setTimeout(resolve, 10))

    toasts
      .querySelector('button')
      ?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerType: 'mouse' }))
    toasts.querySelector('button')?.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    await nextTick()
    expect(open.value).toBe(true)

    elsewhere.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerType: 'mouse' }))
    await vi.waitFor(() => expect(open.value).toBe(false))
  })

  describe('Enter in a text field', () => {
    function pressEnter(el: Element) {
      const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
      el.dispatchEvent(event)
      return event
    }

    async function mountWith(content: () => ReturnType<typeof h>) {
      const Host = defineComponent({
        setup() {
          return () => h(Dialog, { open: true, title: 'Form' }, () => content())
        },
      })
      const wrapper = await mountSuspended(Host, { attachTo: document.body })
      onTestFinished(() => wrapper.unmount())
      await vi.waitFor(() => expect(document.body.querySelector('.ui-dialog__content')).toBeTruthy())
    }

    it('submits the form around the field, with or without a submit button and with several fields', async () => {
      let submits = 0
      await mountWith(() =>
        h(
          'form',
          {
            onSubmit: (e: Event) => {
              e.preventDefault()
              submits += 1
            },
          },
          [h('input', { id: 'first', type: 'text' }), h('input', { id: 'second', type: 'password' })],
        ),
      )

      const event = pressEnter(document.getElementById('second')!)

      expect(submits).toBe(1)
      expect(event.defaultPrevented).toBe(true)
    })

    it('cancels the native default of the submit it fires, so a form without a handler never navigates', async () => {
      const seen: boolean[] = []
      const record = (e: Event) => {
        seen.push(e.defaultPrevented)
      }
      document.addEventListener('submit', record)
      onTestFinished(() => document.removeEventListener('submit', record))
      await mountWith(() => h('form', { id: 'plain' }, [h('input', { id: 'name', type: 'text' })]))

      pressEnter(document.getElementById('name')!)

      expect(seen).toEqual([true])
    })

    it('leaves the native default of a submit it did not fire alone, before and after Enter', async () => {
      const seen: boolean[] = []
      const record = (e: Event) => {
        seen.push(e.defaultPrevented)
      }
      const cancelLast = (e: Event) => e.preventDefault()
      document.addEventListener('submit', record)
      window.addEventListener('submit', cancelLast)
      onTestFinished(() => {
        document.removeEventListener('submit', record)
        window.removeEventListener('submit', cancelLast)
      })
      await mountWith(() =>
        h('form', { id: 'plain' }, [
          h('input', { id: 'name', type: 'text' }),
          h('button', { id: 'send', type: 'submit' }, 'Send'),
        ]),
      )

      pressEnter(document.getElementById('name')!)
      seen.length = 0
      document.getElementById('send')!.click()
      document.forms.namedItem('plain')?.requestSubmit()

      expect(seen).toEqual([false, false])
    })

    it('leaves a field outside any form blocked, as before', async () => {
      await mountWith(() => h('input', { id: 'lonely', type: 'text' }))

      const event = pressEnter(document.getElementById('lonely')!)

      expect(event.defaultPrevented).toBe(true)
    })

    it('does nothing when the field already handled Enter itself', async () => {
      let submits = 0
      let own = 0
      await mountWith(() =>
        h(
          'form',
          {
            onSubmit: (e: Event) => {
              e.preventDefault()
              submits += 1
            },
          },
          [
            h('input', {
              id: 'own',
              type: 'text',
              onKeydown: (e: KeyboardEvent) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  own += 1
                }
              },
            }),
          ],
        ),
      )

      pressEnter(document.getElementById('own')!)

      expect(own).toBe(1)
      expect(submits).toBe(0)
    })

    it('does not touch buttons or checkboxes, whose Enter or Space click is native', async () => {
      let submits = 0
      await mountWith(() =>
        h(
          'form',
          {
            onSubmit: (e: Event) => {
              e.preventDefault()
              submits += 1
            },
          },
          [h('input', { id: 'box', type: 'checkbox' }), h('button', { id: 'go', type: 'submit' }, 'Go')],
        ),
      )

      expect(pressEnter(document.getElementById('box')!).defaultPrevented).toBe(false)
      expect(pressEnter(document.getElementById('go')!).defaultPrevented).toBe(false)
      expect(submits).toBe(0)
    })
  })
})

describe('Dialog focus return', () => {
  it('gives focus back to the trigger of the menu whose item opened it', async () => {
    const open = ref(false)
    const Host = defineComponent({
      setup() {
        return () =>
          h('div', [
            h('button', { id: 'row-menu-trigger', type: 'button' }, 'More'),
            h('div', { role: 'menu', 'aria-labelledby': 'row-menu-trigger' }, [
              h('button', { id: 'row-menu-item', type: 'button', role: 'menuitem' }, 'Delete'),
            ]),
            h(
              Dialog,
              {
                open: open.value,
                title: 'Delete',
                'onUpdate:open': (v: boolean) => {
                  open.value = v
                },
              },
              () => h('p', 'body'),
            ),
          ])
      },
    })
    const wrapper = await mountSuspended(Host, { attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    document.getElementById('row-menu-item')?.focus()
    open.value = true
    await vi.waitFor(() => expect(document.body.querySelector('.ui-dialog__content')).toBeTruthy())
    document.getElementById('row-menu-item')?.remove()

    escape()
    await vi.waitFor(() => expect(open.value).toBe(false))
    await vi.waitFor(() => expect(document.activeElement?.id).toBe('row-menu-trigger'))
  })

  it('gives focus back to the button that opened it', async () => {
    const open = ref(false)
    const Host = defineComponent({
      setup() {
        return () =>
          h('div', [
            h('button', { id: 'opener', type: 'button' }, 'Open'),
            h(
              Dialog,
              {
                open: open.value,
                title: 'Edit',
                'onUpdate:open': (v: boolean) => {
                  open.value = v
                },
              },
              () => h('p', 'body'),
            ),
          ])
      },
    })
    const wrapper = await mountSuspended(Host, { attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    document.getElementById('opener')?.focus()
    open.value = true
    await vi.waitFor(() => expect(document.body.querySelector('.ui-dialog__content')).toBeTruthy())

    escape()
    await vi.waitFor(() => expect(open.value).toBe(false))
    await vi.waitFor(() => expect(document.activeElement?.id).toBe('opener'))
  })

  it('lets the caller choose where focus goes when that button is gone', async () => {
    const open = ref(false)
    const Host = defineComponent({
      setup() {
        const focusNext = (event: Event) => {
          event.preventDefault()
          document.getElementById('next')?.focus()
        }
        return () =>
          h('div', [
            open.value ? undefined : h('button', { id: 'opener', type: 'button' }, 'Open'),
            h('button', { id: 'next', type: 'button' }, 'Next'),
            h(
              Dialog,
              {
                open: open.value,
                title: 'Edit',
                'onUpdate:open': (v: boolean) => {
                  open.value = v
                },
                onOpenerGone: focusNext,
              },
              () => h('p', 'body'),
            ),
          ])
      },
    })
    const wrapper = await mountSuspended(Host, { attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    document.getElementById('opener')?.focus()
    open.value = true
    await vi.waitFor(() => expect(document.body.querySelector('.ui-dialog__content')).toBeTruthy())

    escape()
    await vi.waitFor(() => expect(document.activeElement?.id).toBe('next'))
  })
})
