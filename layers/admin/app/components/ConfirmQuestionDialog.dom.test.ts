import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import ConfirmQuestionDialog from './ConfirmQuestionDialog.vue'
import { answerQuestion, askQuestion, currentQuestion } from '../composables/useConfirmQuestion'

const question = { title: 'Discard this?', text: 'It is lost.', confirm: 'Discard', keep: 'Keep editing' }

afterEach(() => answerQuestion(false))

async function host() {
  const wrapper = await mountSuspended(ConfirmQuestionDialog, { attachTo: document.body })
  onTestFinished(() => wrapper.unmount())
  return wrapper
}

const dialog = () => document.querySelector('[role="dialog"]')
const button = (test: string) => document.querySelector<HTMLButtonElement>(`[data-test="${test}"]`)

function typing(): HTMLInputElement {
  const input = document.createElement('input')
  document.body.append(input)
  input.focus()
  onTestFinished(() => input.remove())
  return input
}

describe('the question before something is lost', () => {
  it('keeps a file name in the title apart, which gets no added hyphen', async () => {
    await host()
    void askQuestion({ ...question, title: 'Discard “a-long-name.png”?', file: 'a-long-name.png' })
    await flushPromises()

    await vi.waitFor(() => expect(document.querySelector('.ui-dialog__file')?.textContent).toBe('a-long-name.png'))
  })

  it('shows what is asked, what follows and what the buttons do', async () => {
    await host()

    void askQuestion(question)
    await vi.waitFor(() => expect(dialog()).not.toBeNull())

    expect(dialog()?.textContent).toContain('Discard this?')
    expect(dialog()?.textContent).toContain('It is lost.')
    expect(button('question-keep')?.textContent?.trim()).toBe('Keep editing')
    expect(button('question-confirm')?.textContent?.trim()).toBe('Discard')
  })

  it('draws what follows as a warning where the question has one', async () => {
    await host()
    void askQuestion({
      title: 'Restore 24 entries?',
      warning: ['Three are public again.', 'Others come back as drafts.'],
      confirm: 'Restore',
      harmless: true,
    })

    await vi.waitFor(() =>
      expect(
        [...document.querySelectorAll('[role="dialog"] .ui-alert--warning p')].map((line) => line.textContent),
      ).toEqual(['Three are public again.', 'Others come back as drafts.']),
    )
    expect(document.querySelector('.ui-dialog__desc')).toBeNull()
  })

  it('draws several things that follow as a list', async () => {
    await host()
    void askQuestion({
      title: 'Remove content?',
      warning: [
        'This is removed:',
        [
          { name: 'First', text: ': 1 table.' },
          { name: 'Second', text: ': 1 image.' },
        ],
      ],
      confirm: 'Remove',
    })

    await vi.waitFor(() =>
      expect(
        [...document.querySelectorAll('[role="dialog"] .ui-alert--warning li')].map((line) => line.textContent),
      ).toEqual(['First: 1 table.', 'Second: 1 image.']),
    )
    expect(document.querySelectorAll('[role="dialog"] .ui-alert--warning p')).toHaveLength(1)
  })

  it('puts the focus on the button that loses nothing', async () => {
    await host()

    void askQuestion(question)

    await vi.waitFor(() => expect(document.activeElement).toBe(button('question-keep')))
  })

  it.each([
    ['the confirm button', () => button('question-confirm')?.click(), true],
    ['the keep button', () => button('question-keep')?.click(), false],
    ['the close button', () => button('dialog-close')?.click(), false],
    [
      'Escape',
      () => document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
      false,
    ],
  ])('answers through %s and gives the focus back', async (_name, press, yes) => {
    await host()
    const input = typing()

    const asked = askQuestion(question)
    await vi.waitFor(() => expect(dialog()?.contains(document.activeElement)).toBe(true))
    press()

    await expect(asked).resolves.toBe(yes)
    await vi.waitFor(() => expect(dialog()).toBeNull())
    await vi.waitFor(() => expect(document.activeElement).toBe(input))
  })

  it('returns the focus to where each new question was asked from', async () => {
    await host()
    const first = typing()
    void askQuestion(question)
    await vi.waitFor(() => expect(dialog()).not.toBeNull())
    answerQuestion(false)
    await vi.waitFor(() => expect(document.activeElement).toBe(first))

    const second = typing()
    void askQuestion(question)
    await vi.waitFor(() => expect(dialog()?.contains(document.activeElement)).toBe(true))
    answerQuestion(false)

    await vi.waitFor(() => expect(document.activeElement).toBe(second))
  })

  it('answers with no once another page is shown', async () => {
    await host()
    const asked = askQuestion(question)

    await useRouter().push('/elsewhere')
    await flushPromises()

    await expect(asked).resolves.toBe(false)
    expect(currentQuestion()).toBeNull()
  })
})
