import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { h, type VNode } from 'vue'
import Dialog from './Dialog.vue'
import DialogCancel from './DialogCancel.vue'
import Button from './Button.vue'

async function open(
  props: Record<string, unknown>,
  body: () => VNode[] = () => [],
  confirm: 'primary' | 'danger-primary' = 'danger-primary',
) {
  const wrapper = await mountSuspended(
    {
      render: () =>
        h(
          Dialog,
          { open: true, title: 'Delete', ...props },
          {
            default: body,
            footer: () => [h(DialogCancel), h(Button, { variant: confirm, id: 'go' }, () => 'Delete')],
          },
        ),
    },
    { attachTo: document.body },
  )
  onTestFinished(() => wrapper.unmount())
  await vi.waitFor(() => expect(document.getElementById('go')).toBeTruthy())
  return wrapper
}

const focused = () => document.activeElement
const cancel = () => document.querySelector('[data-dialog-cancel]')
const close = () => document.querySelector('[data-test="dialog-close"]')

describe('where a dialog opens', () => {
  it('opens a dialog that destroys something on Cancel', async () => {
    await open({})

    await vi.waitFor(() => expect(focused()).toBe(cancel()))
  })

  it('opens it on its field where it has one', async () => {
    await open({}, () => [h('textarea', { id: 'why' })])

    await vi.waitFor(() => expect(focused()?.id).toBe('why'))
  })

  it('opens on Cancel where the only field is a box to tick', async () => {
    await open({}, () => [h('input', { type: 'checkbox' })])

    await vi.waitFor(() => expect(focused()).toBe(cancel()))
  })

  it('leaves the start of any other dialog as it is', async () => {
    await open({}, () => [], 'primary')

    await vi.waitFor(() => expect(focused()).toBe(close()))
  })
})
