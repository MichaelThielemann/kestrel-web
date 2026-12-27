import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { nextTick } from 'vue'
import { en } from '#kestrel-admin/i18n/en'
import CollectionPublishDialog from './CollectionPublishDialog.vue'
import { replyToQuestion } from '../utils/__fixtures__/answer-question'
import { currentQuestion } from '../composables/useConfirmQuestion'
import { flushPromises } from '@vue/test-utils'
import { leaveAndStay, tabCloseWarns } from '../utils/__fixtures__/leave-page'
import { mountOnPage } from '../utils/__fixtures__/mount-on-page'

const entry = (id: string) => ({ id, name: `Entry ${id}`, updatedAt: 0, to: `/admin/blog/${id}` })

async function open(props: Record<string, unknown>) {
  const wrapper = await mountSuspended(CollectionPublishDialog, {
    props: { open: true, entries: [entry('a'), entry('b')], ...props },
    attachTo: document.body,
  })
  onTestFinished(() => wrapper.unmount())
  await nextTick()
  return wrapper
}

const title = () => document.querySelector('.ui-dialog__title')?.textContent?.trim()
const button = (text: string) =>
  Array.from(document.querySelectorAll<HTMLButtonElement>('.ui-dialog__content button')).find(
    (el) => el.textContent?.trim() === text,
  )

async function type(text: string) {
  const area = document.querySelector<HTMLTextAreaElement>('.ui-dialog__content textarea')!
  area.value = text
  area.dispatchEvent(new Event('input'))
  await nextTick()
}

const step = { action: 'Unpublish', toLive: false, offLive: true, comment: 'optional' as const, verb: 'unpublish' }

afterEach(() => vi.restoreAllMocks())

describe('CollectionPublishDialog', () => {
  it("asks a step with one of the admin's own verbs as it asks without steps, with number and noun on a button without an icon", async () => {
    await open({ step, live: false })
    expect(title()).toBe(en['list.unpublishTitlePlural'].replace('{n}', '2'))
    expect(button('Unpublish 2 entries')?.querySelector('svg')).toBeNull()
  })

  it('keeps the form of a label of the project', async () => {
    await open({ step: { ...step, action: 'Send back', verb: undefined }, live: false })
    expect(title()).toBe(en['list.stepTitle'].replace('{n}', '2').replace('{action}', 'Send back'))
  })

  it('says there is nothing to unpublish without a step', async () => {
    await open({ entries: [], live: false })
    expect(title()).toBe(en['list.nothing.unpublish'])
  })

  it('keeps the name of a step of the project when there is nothing to do', async () => {
    await open({ entries: [], step: { ...step, action: 'Send back', verb: undefined } })
    expect(title()).toBe(en['list.nothing.other'].replace('{action}', 'Send back'))
  })

  it.each([
    ['publish', 'list.nothing.publish'],
    ['unpublish', 'list.nothing.unpublish'],
    ['approve', 'list.nothing.approve'],
  ] as const)('says there is nothing to %s', async (verb, key) => {
    await open({ entries: [], step: { ...step, verb } })
    expect(title()).toBe(en[key])
  })

  it.each([
    [
      'a close button that stands alone with a border, with nothing to do',
      { entries: [], step },
      'common.close',
      'ui-button--secondary',
    ],
    [
      'a close button that stands alone with a border, with everything refused',
      {
        failures: [
          { id: 'a', reason: 'No', triable: false },
          { id: 'b', reason: 'No', triable: false },
        ],
      },
      'common.close',
      'ui-button--secondary',
    ],
    ['the cancel button beside the action without', {}, 'common.cancel', 'ui-button--ghost'],
  ] as const)('draws %s', async (_case, props, key, variant) => {
    await open(props)
    expect(button(en[key])!.classList).toContain(variant)
  })

  it('shows a refusal without words as an error, in its row and on the dialog', async () => {
    await open({
      failures: [
        { id: 'a', reason: { message: 'Unknown cause.', unworded: 'all' }, triable: false },
        { id: 'b', reason: 'No', triable: false },
      ],
    })
    expect(document.querySelectorAll('.ui-note-line--error')).toHaveLength(1)
    expect(document.querySelectorAll('.ui-note-line--warning')).toHaveLength(1)
  })

  it('says the outcome once on screen, in the title, and announces the count without showing it', async () => {
    await open({ failures: [{ id: 'a', reason: 'Not allowed', triable: false }], done: 1 })
    const status = document.querySelector('.ui-dialog__content [role="status"]')

    expect(document.querySelector('.ui-dialog__content .ui-alert')).toBeNull()
    expect(status?.classList).toContain('ui-live-status')
    expect(status?.textContent).toBe(`${en['list.publishOutcome'].replace('{done}', '1').replace('{failed}', '1')}.`)
  })

  it('counts an entry the server was not ready for as not run, not as failed', async () => {
    await open({ failures: [{ id: 'a', reason: 'Wait.', triable: true, notRun: true }], done: 1 })

    expect(document.querySelector('.ui-dialog__title')?.textContent).toBe(
      en['list.notRunTitle'].replace('{action}', en['list.bulkPublish']).replace('{n}', '1'),
    )
    expect(document.querySelector('.ui-dialog__content [role="status"]')?.textContent).not.toContain('failed')
  })

  it('lists refused and retried entries as rows', async () => {
    await open({
      failures: [
        { id: 'a', reason: 'Not allowed', triable: false },
        { id: 'b', reason: 'Busy', triable: true },
      ],
    })
    expect(document.querySelectorAll('.ui-row-list')).toHaveLength(2)
  })

  it('shows an entry deleted meanwhile without a link', async () => {
    await open({
      entries: [{ id: 'a', name: 'Hafen', updatedAt: 0 }],
      failures: [{ id: 'a', reason: 'Gone', triable: false }],
    })
    expect(document.querySelector('.ui-reference-list a')).toBeNull()
    expect(document.querySelector('.ui-reference-list')?.textContent).toContain('Hafen')
  })

  it.each([
    ['the cancel button', () => button(en['common.cancel'])!.click()],
    ['the close button', () => document.querySelector<HTMLButtonElement>('[data-test="dialog-close"]')!.click()],
    [
      'Escape',
      () =>
        document
          .querySelector('.ui-dialog__content textarea')!
          .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
    ],
  ])('asks before %s drops a typed comment', async (_case, close) => {
    const wrapper = await open({ step, live: false })
    await type('because')

    close()

    expect((await replyToQuestion(false)).title).toBe(en['ask.input.title'])
    expect(wrapper.emitted('update:open')).toBeUndefined()
  })

  it.each([
    [12, 'Entries with their last change (10 of 12):'],
    [10, 'Entries with their last change:'],
    [130, 'Entries with their last change (10 of 130):'],
  ])('says above a list of %i entries how many of them show', async (count, lead) => {
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('collection-publish__list') ? 280 : 0
    })
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(28)
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
      return 28 * [...(this.parentElement?.children ?? [])].indexOf(this)
    })
    await open({ entries: Array.from({ length: count }, (_, n) => entry(String(n))) })
    await expect.poll(() => document.querySelector('.collection-publish__lead')?.textContent).toBe(lead)
  })

  it('puts the focus into the comment a step needs and got none for', async () => {
    const wrapper = await open({ step: { ...step, comment: 'required' }, live: false })
    button('Unpublish 2 entries')!.click()
    await flushPromises()
    expect(wrapper.emitted('confirm')).toBeUndefined()
    expect(document.activeElement).toBe(document.querySelector('.ui-dialog__content textarea'))
  })

  it('closes without a question while nothing is typed', async () => {
    const wrapper = await open({ step, live: false })
    button(en['common.cancel'])!.click()
    await flushPromises()
    expect(currentQuestion()).toBeNull()
    expect(wrapper.emitted('update:open')).toEqual([[false]])
  })
})

describe('CollectionPublishDialog and leaving', () => {
  it('sends a comment as it was typed', async () => {
    const wrapper = await open({ step, live: false })
    await type(' Done.\n')

    button('Unpublish 2 entries')!.click()
    await nextTick()
    expect(wrapper.emitted('confirm')).toEqual([[' Done.\n']])
  })

  it('asks before a navigation drops a typed comment', async () => {
    const wrapper = await mountOnPage(CollectionPublishDialog, {
      open: true,
      entries: [entry('a'), entry('b')],
      step,
      live: false,
    })
    await vi.waitFor(() => expect(document.querySelector('.ui-dialog__content textarea')).not.toBeNull())
    expect(tabCloseWarns()).toBe(false)
    await type('because')

    expect(tabCloseWarns()).toBe(true)
    expect((await leaveAndStay(wrapper.vm.$router)).title).toBe(en['ask.input.title'])
  })
})
