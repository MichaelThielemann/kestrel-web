import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { nextTick } from 'vue'
import { en } from '#kestrel-admin/i18n/en'
import type { WorkflowDialogRequest } from '../utils/workflow-transitions'
import WorkflowDialog from './WorkflowDialog.vue'
import { replyToQuestion } from '../utils/__fixtures__/answer-question'
import { leaveAndStay, tabCloseWarns } from '../utils/__fixtures__/leave-page'
import { mountOnPage } from '../utils/__fixtures__/mount-on-page'

async function open(request: WorkflowDialogRequest, extra: Record<string, unknown> = {}) {
  const wrapper = await mountSuspended(WorkflowDialog, {
    props: { request, busy: false, dirty: false, ...extra },
    attachTo: document.body,
  })
  onTestFinished(() => wrapper.unmount())
  await nextTick()
  return wrapper
}

const buttons = () => Array.from(document.querySelectorAll<HTMLButtonElement>('.ui-dialog__content button'))
const button = (text: string) => buttons().find((el) => el.textContent?.trim() === text)

describe('WorkflowDialog', () => {
  it('names the entry the step is run on', async () => {
    await open({ kind: 'run', action: 'Unpublish', comment: 'none' }, { name: 'Summer party' })

    expect(document.querySelector('.ui-dialog__title')?.textContent).toBe(
      en['workflow.runTitleOf'].replace('{action}', 'Unpublish').replace('{name}', 'Summer party'),
    )
  })

  it.each([
    ['says that the entry is no longer public after a step that takes it offline', true],
    ['says nothing about that after any other step', false],
  ])('%s', async (_title, takesOffline) => {
    await open({ kind: 'run', action: 'Unpublish', comment: 'optional', ...(takesOffline ? { takesOffline } : {}) })

    expect(document.querySelector('.ui-dialog__content')?.textContent?.includes(en['workflow.goesOffline'])).toBe(
      takesOffline,
    )
  })

  it('asks for a comment before it runs a step and sends it as it was typed', async () => {
    const wrapper = await open({ kind: 'run', action: 'Approve', comment: 'optional' })

    expect(document.body.textContent).toContain(en['workflow.commentOptional'])
    const area = document.querySelector<HTMLTextAreaElement>('.ui-dialog__content textarea')
    expect(area).not.toBeNull()
    if (area) {
      area.value = '  ready  '
      area.dispatchEvent(new Event('input'))
    }
    button('Approve')?.click()
    await nextTick()
    expect(wrapper.emitted('run')).toEqual([['  ready  ']])
  })

  it('does not run a step that needs a comment while it is empty and says why', async () => {
    const wrapper = await open({ kind: 'run', action: 'Reject', comment: 'required' })

    button('Reject')?.click()
    await nextTick()
    expect(wrapper.emitted('run')).toBeUndefined()
    expect(document.body.textContent).toContain(en['workflow.commentMissing'])
  })

  it('says that a required comment of white space only holds nothing', async () => {
    const wrapper = await open({ kind: 'run', action: 'Reject', comment: 'required' })
    const area = document.querySelector<HTMLTextAreaElement>('.ui-dialog__content textarea')!
    area.value = ' \n '
    area.dispatchEvent(new Event('input'))

    button('Reject')?.click()
    await nextTick()
    expect(wrapper.emitted('run')).toBeUndefined()
    expect(document.body.textContent).toContain(en['workflow.commentBlank'])
    expect(document.body.textContent).toContain(en['workflow.commentBlank.fix'])
    expect(document.body.textContent).not.toContain(en['workflow.commentMissing'])
  })

  it('takes the focus to the comment that is missing', async () => {
    await open({ kind: 'run', action: 'Reject', comment: 'required' })

    button('Reject')?.focus()
    button('Reject')?.click()

    await vi.waitFor(() => expect(document.activeElement).toBe(document.querySelector('.ui-dialog__content textarea')))
  })

  it('says the unsaved changes are saved first', async () => {
    await open({ kind: 'run', action: 'Approve', comment: 'optional' }, { dirty: true })
    expect(document.body.textContent).toContain(en['workflow.saveFirst'])
  })

  it('says in one notice that the unsaved changes go into the working copy', async () => {
    await open(
      { kind: 'run', action: 'Unpublish', comment: 'none', savesToCopy: true, keepsCopy: true },
      { dirty: true },
    )
    expect(document.body.textContent).toContain(en['workflow.saveToCopyFirst'])
    expect(document.body.textContent).not.toContain(en['workflow.copyKept'])
    expect(document.body.textContent).not.toContain(en['workflow.saveFirst'])
  })

  it('keeps the comment when the step is offered without the input, and asks for a required one', async () => {
    const request: WorkflowDialogRequest = { kind: 'run', action: 'Unpublish', comment: 'required' }
    const wrapper = await open(request, { dirty: true })
    const area = () => document.querySelector<HTMLTextAreaElement>('.ui-dialog__content textarea')
    const write = (text: string) => {
      const field = area()
      if (field) {
        field.value = text
        field.dispatchEvent(new Event('input'))
      }
    }
    write('Because of the prices')
    await wrapper.setProps({ request: { ...request, refused: { text: 'Title is missing.', tone: 'warning' } } })
    await nextTick()
    expect(area()?.value).toBe('Because of the prices')

    write('')
    button(en['workflow.withoutInput'])?.click()
    await nextTick()
    expect(wrapper.emitted('withoutInput')).toBeUndefined()

    write('Because of the prices')
    button(en['workflow.withoutInput'])?.click()
    await nextTick()
    expect(wrapper.emitted('withoutInput')).toEqual([['Because of the prices']])
  })

  it('names why the input could not be saved and runs the step only without it', async () => {
    const wrapper = await open(
      {
        kind: 'run',
        action: 'Unpublish',
        comment: 'none',
        keepsCopy: true,
        refused: { text: 'Title is missing.', tone: 'warning' },
      },
      { dirty: true },
    )
    expect(document.body.textContent).toContain('Title is missing.')
    expect(document.body.textContent).toContain(en['workflow.inputLost'])
    expect(button('Unpublish')).toBeUndefined()

    button(en['workflow.withoutInput'])?.click()
    await nextTick()
    expect(wrapper.emitted('withoutInput')).toEqual([['']])
    expect(wrapper.emitted('run')).toBeUndefined()
  })

  it('names the time zone and refuses to schedule without a time', async () => {
    const wrapper = await open({ kind: 'schedule', action: 'Publish', comment: 'none' })

    expect(document.body.textContent).toContain(
      en['workflow.scheduleZone'].replace('{zone}', Intl.DateTimeFormat().resolvedOptions().timeZone),
    )
    button(en['workflow.scheduleConfirm'])?.click()
    await nextTick()
    expect(wrapper.emitted('schedule')).toBeUndefined()
    expect(document.body.textContent).toContain(en['workflow.scheduleEmpty'])
  })

  it('does not schedule the date from before when the typed one does not exist, and says why', async () => {
    const wrapper = await open({ kind: 'schedule', action: 'Publish', comment: 'none' })
    const type = async (part: string, digits: string) => {
      const segment = document.body.querySelector<HTMLElement>(`[data-date-part="${part}"]`)
      segment?.dispatchEvent(new Event('pointerdown', { bubbles: true }))
      segment?.focus()
      for (const key of digits) {
        document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
        await nextTick()
      }
    }
    await type('month', '02292028')
    const time = document.body.querySelector<HTMLInputElement>('.ui-datepicker__clock input')!
    time.value = '09:30'
    time.dispatchEvent(new Event('input'))
    time.dispatchEvent(new Event('blur'))
    await nextTick()
    expect(document.body.querySelector('.workflow-dialog__result')).not.toBeNull()

    await type('year', '2027')
    await nextTick()
    button(en['workflow.scheduleConfirm'])?.click()
    await nextTick()
    expect(wrapper.emitted('schedule')).toBeUndefined()
    expect(document.body.querySelector('.workflow-dialog__result')).toBeNull()
    expect(document.body.textContent).toContain('02/29/2027 does not exist. The month has 28 days.')
    expect(document.body.querySelector('.ui-datepicker__field')?.getAttribute('aria-invalid')).toBe('true')
    expect(document.body.querySelector('.ui-datepicker__clock input')?.getAttribute('aria-invalid')).toBeNull()

    await type('day', '28')
    button(en['workflow.scheduleConfirm'])?.click()
    await nextTick()
    expect(wrapper.emitted('schedule')).toEqual([[new Date(2027, 1, 28, 9, 30).getTime()]])
  })

  it('warns that the unsaved changes are not part of what is scheduled', async () => {
    await open({ kind: 'schedule', action: 'Publish', comment: 'none' }, { dirty: true })
    expect(document.body.textContent).toContain(en['workflow.scheduleDirty'])
  })

  it('names the time an existing schedule has when the step is planned again', async () => {
    await open({ kind: 'schedule', action: 'Publish', comment: 'none', existingAt: Date.UTC(2030, 0, 15, 10, 0) })
    expect(document.body.textContent).toContain('“Publish”')
  })

  it('cancels without running anything', async () => {
    const wrapper = await open({ kind: 'run', action: 'Approve', comment: 'optional' })
    button(en['common.cancel'])?.click()
    await nextTick()
    expect(wrapper.emitted('cancel')).toHaveLength(1)
    expect(wrapper.emitted('run')).toBeUndefined()
  })

  it.each([false, true])('asks before closing drops a typed comment (discard: %s)', async (discard) => {
    const wrapper = await open({ kind: 'run', action: 'Approve', comment: 'optional' })
    const area = document.querySelector<HTMLTextAreaElement>('.ui-dialog__content textarea')!
    area.value = 'why'
    area.dispatchEvent(new Event('input'))
    await nextTick()

    button(en['common.cancel'])?.click()

    expect((await replyToQuestion(discard)).title).toBe(en['ask.input.title'])
    expect(wrapper.emitted('cancel')).toEqual(discard ? [[]] : undefined)
  })

  it('says why a planned step would not go live as it is, with what to do, and still plans it', async () => {
    await open(
      { kind: 'schedule', action: 'Publish', comment: 'none' },
      { blocked: { cause: 'Would not go live as it is.', fix: 'Fill in the fields.' } },
    )

    const alert = document.querySelector('.ui-dialog__content [role="status"], .ui-dialog__content [role="alert"]')
    expect(alert?.textContent).toContain('Would not go live as it is.')
    expect(alert?.textContent).toContain(`${en['fix.label']}: Fill in the fields.`)
    expect(button(en['workflow.scheduleConfirm'])?.disabled).toBe(false)
  })
})

describe('WorkflowDialog and leaving', () => {
  it('asks before a navigation drops a typed comment', async () => {
    const wrapper = await mountOnPage(WorkflowDialog, {
      request: { kind: 'run', action: 'Approve', comment: 'optional' },
      busy: false,
      dirty: false,
    })
    await vi.waitFor(() => expect(document.querySelector('.ui-dialog__content textarea')).not.toBeNull())
    expect(tabCloseWarns()).toBe(false)
    const area = document.querySelector<HTMLTextAreaElement>('.ui-dialog__content textarea')!
    area.value = 'why'
    area.dispatchEvent(new Event('input'))
    await nextTick()

    expect(tabCloseWarns()).toBe(true)
    expect((await leaveAndStay(wrapper.vm.$router)).title).toBe(en['ask.input.title'])
    expect(wrapper.findComponent(WorkflowDialog).emitted('cancel')).toBeUndefined()
  })
})
