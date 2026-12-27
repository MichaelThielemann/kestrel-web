import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it } from 'vitest'
import { defineComponent, h, nextTick, reactive } from 'vue'
import { en } from '#kestrel-admin/i18n/en'
import AdminNoticeLine from './AdminNoticeLine.vue'
import BulkBar from './ui/BulkBar.vue'

const state = reactive({ wanted: true, action: true, selection: false, dismissed: 0 })
const Page = defineComponent({
  setup: () => () =>
    h('main', { id: 'admin-main', tabindex: -1 }, [
      state.selection ? h(BulkBar, { count: 1 }) : null,
      h(
        AdminNoticeLine,
        {
          wanted: state.wanted,
          onDismiss: () => {
            state.dismissed += 1
          },
        },
        {
          default: () => h('span', 'A job runs'),
          ...(state.action ? { actions: () => h('button', { id: 'cancel' }, 'Cancel') } : {}),
        },
      ),
    ]),
})

let unmount = () => {}
afterEach(() => {
  unmount()
  Object.assign(state, { wanted: true, action: true, selection: false, dismissed: 0 })
})

async function page() {
  const wrapper = await mountSuspended(Page, { attachTo: document.body })
  unmount = () => wrapper.unmount()
  return wrapper
}
const line = () => document.querySelector('.admin-notice')
const focused = () => document.activeElement?.id

describe('a notice line of the admin', () => {
  it('gives the focus to the page when it goes while a button in it has it', async () => {
    await page()
    document.querySelector<HTMLElement>('#cancel')?.focus()
    state.wanted = false
    await nextTick()
    expect(line()).toBeNull()
    expect(focused()).toBe('admin-main')
  })

  it('keeps the focus in it when only the button with the focus goes', async () => {
    await page()
    document.querySelector<HTMLElement>('#cancel')?.focus()
    state.action = false
    await nextTick()
    expect(document.activeElement?.getAttribute('aria-label')).toBe(en['transfer.notice.dismiss'])
  })

  it('is kept clear of toasts', async () => {
    await page()
    expect(line()?.hasAttribute('data-toast-clear')).toBe(true)
  })

  it('takes no focus that was elsewhere', async () => {
    await page()
    state.wanted = false
    await nextTick()
    expect(document.activeElement).toBe(document.body)
  })

  it('says it was dismissed and hands the focus to the page', async () => {
    const wrapper = await page()
    const close = wrapper.get(`button[aria-label="${en['transfer.notice.dismiss']}"]`)
    if (close.element instanceof HTMLElement) close.element.focus()
    await close.trigger('click')
    expect(state.dismissed).toBe(1)
    expect(line()).toBeNull()
    expect(focused()).toBe('admin-main')
  })

  it('leaves its row in place while entries are selected', async () => {
    await page()
    state.selection = true
    await nextTick()
    state.wanted = false
    await nextTick()
    expect(line()?.hasAttribute('inert')).toBe(true)
    state.selection = false
    await nextTick()
    await nextTick()
    expect(line()).toBeNull()
  })
})
