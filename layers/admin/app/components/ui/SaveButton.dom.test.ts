import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { nextTick } from 'vue'
import { en } from '#kestrel-admin/i18n/en'
import SaveButton from './SaveButton.vue'

async function mount(props: Record<string, unknown>) {
  const wrapper = await mountSuspended(SaveButton, { props: { state: 'save', ...props }, attachTo: document.body })
  onTestFinished(() => wrapper.unmount())
  return { wrapper, button: wrapper.get('button') }
}

const words = (button: { findAll: (selector: string) => { attributes: (name: string) => string | undefined }[] }) =>
  button.findAll('[data-word]').map((ghost) => ghost.attributes('data-word'))

describe('SaveButton', () => {
  it('offers to save and submits its form', async () => {
    const { button } = await mount({ form: 'editor-form' })

    expect(button.text()).toBe(en['common.save'])
    expect(button.attributes('type')).toBe('submit')
    expect(button.attributes('form')).toBe('editor-form')
    expect(button.attributes('aria-disabled')).toBeUndefined()
  })

  it.each([
    ['saving', en['editorStatus.word.saving']],
    ['saved', en['editorStatus.word.saved']],
  ])('says %s and stays in the tab order, inactive', async (state, word) => {
    const { button } = await mount({ state })

    expect(button.text()).toBe(word)
    expect(button.attributes('aria-disabled')).toBe('true')
    expect(button.attributes('disabled')).toBeUndefined()
    expect(button.attributes('data-state')).toBe(state)
  })

  it('marks a running save busy', async () => {
    const { button } = await mount({ state: 'saving' })
    expect(button.attributes('aria-busy')).toBe('true')
  })

  it('submits nothing while inactive, and keeps the focus', async () => {
    const form = document.createElement('form')
    form.id = 'inactive-form'
    const submitted = vi.fn((event: Event) => event.preventDefault())
    form.addEventListener('submit', submitted)
    document.body.append(form)
    onTestFinished(() => form.remove())
    const { wrapper, button } = await mount({ state: 'saved', form: 'inactive-form' })
    const element = button.element as HTMLButtonElement
    element.focus()

    element.click()
    await wrapper.setProps({ state: 'save', off: true })
    element.click()

    expect(submitted).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(element)
  })

  it('names why it cannot save', async () => {
    const { button } = await mount({ off: true, reason: 'Nothing to do' })

    const described = button
      .attributes('aria-describedby')!
      .split(' ')
      .map((id) => document.getElementById(id)?.textContent)
    expect(described).toContain('Nothing to do')
  })

  it('describes a saved form by the time of the save', async () => {
    const { button } = await mount({ state: 'saved', savedAt: Date.now() - 5 * 60_000 - 5_000 })

    const id = button.attributes('aria-describedby')!.split(' ')[0]!
    expect(document.getElementById(id)?.textContent).toBe(
      en['editorStatus.word.savedAgo'].replace('{time}', '5 min. ago'),
    )
  })

  it('keeps room for every word it can show, out of the reach of assistive technology', async () => {
    const { wrapper, button } = await mount({})
    const expected = [en['common.save'], en['editorStatus.word.saving'], en['editorStatus.word.saved']]

    expect(words(button)).toEqual(expected)
    for (const ghost of button.findAll('[data-word]')) expect(ghost.attributes('aria-hidden')).toBe('true')

    await wrapper.setProps({ state: 'saved' })
    expect(words(button)).toEqual(expected)
  })

  it('takes another word for saving something anew, with room for it', async () => {
    const { button } = await mount({ label: 'Create again' })

    expect(button.text()).toBe('Create again')
    expect(words(button)).toContain('Create again')
  })

  it('takes its longer name only while it offers to save', async () => {
    const { wrapper, button } = await mount({ name: en['workingCopy.saveName'] })
    expect(button.attributes('aria-label')).toBe(en['workingCopy.saveName'])

    await wrapper.setProps({ state: 'saved' })
    await nextTick()
    expect(button.attributes('aria-label')).toBeUndefined()
  })

  it('keeps its word as its name where only the mark fits', async () => {
    const { wrapper, button } = await mount({ iconOnly: true })
    expect(button.text()).toBe('')
    expect(button.attributes('aria-label')).toBe(en['common.save'])

    await wrapper.setProps({ state: 'saved' })
    expect(button.attributes('aria-label')).toBe(en['editorStatus.word.saved'])
  })
})
