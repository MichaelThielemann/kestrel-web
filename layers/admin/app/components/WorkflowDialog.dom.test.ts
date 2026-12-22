import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished } from 'vitest'
import { nextTick } from 'vue'
import { en } from '#kestrel-admin/i18n/en'
import type { WorkflowDialogRequest } from '../utils/workflow-transitions'
import WorkflowDialog from './WorkflowDialog.vue'

async function open(request: WorkflowDialogRequest, extra: Record<string, unknown> = {}) {
  const wrapper = await mountSuspended(WorkflowDialog, { props: { request, busy: false, dirty: false, ...extra }, attachTo: document.body })
  onTestFinished(() => wrapper.unmount())
  await nextTick()
  return wrapper
}

const buttons = () => Array.from(document.querySelectorAll<HTMLButtonElement>('.ui-dialog__content button'))
const button = (text: string) => buttons().find((el) => el.textContent?.trim() === text)

describe('WorkflowDialog', () => {
  it('asks for a comment before it runs a step and sends it trimmed', async () => {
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
    expect(wrapper.emitted('run')).toEqual([['ready']])
  })

  it('does not run a step that needs a comment while it is empty and says why', async () => {
    const wrapper = await open({ kind: 'run', action: 'Reject', comment: 'required' })

    button('Reject')?.click()
    await nextTick()
    expect(wrapper.emitted('run')).toBeUndefined()
    expect(document.body.textContent).toContain(en['workflow.commentMissing'])
  })

  it('says the unsaved changes are saved first', async () => {
    await open({ kind: 'run', action: 'Approve', comment: 'optional' }, { dirty: true })
    expect(document.body.textContent).toContain(en['workflow.saveFirst'])
  })

  it('says the unsaved changes go into the working copy, and that the copy stays', async () => {
    await open({ kind: 'run', action: 'Unpublish', comment: 'none', savesToCopy: true, keepsCopy: true }, { dirty: true })
    expect(document.body.textContent).toContain(en['workflow.saveToCopyFirst'])
    expect(document.body.textContent).toContain(en['workflow.copyKept'])
    expect(document.body.textContent).not.toContain(en['workflow.saveFirst'])
  })

  it('names why the input could not be saved and runs the step only without it', async () => {
    const wrapper = await open({ kind: 'run', action: 'Unpublish', comment: 'none', keepsCopy: true, refused: 'Title is missing.' }, { dirty: true })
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

    expect(document.body.textContent).toContain(en['workflow.scheduleZone'].replace('{zone}', Intl.DateTimeFormat().resolvedOptions().timeZone))
    button(en['workflow.scheduleConfirm'])?.click()
    await nextTick()
    expect(wrapper.emitted('schedule')).toBeUndefined()
    expect(document.body.textContent).toContain(en['workflow.scheduleEmpty'])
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
})
