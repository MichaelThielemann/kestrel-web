import { flushPromises } from '@vue/test-utils'
import { expect, vi } from 'vitest'
import { answerQuestion, currentQuestion, type Question } from '../../composables/useConfirmQuestion'

/** Waits for the question on screen, answers it and returns it. */
export async function replyToQuestion(yes: boolean): Promise<Question> {
  await vi.waitFor(() => expect(currentQuestion()).not.toBeNull())
  const open = currentQuestion()
  if (!open) throw new Error('no question is open')
  answerQuestion(yes)
  await flushPromises()
  return open.question
}
