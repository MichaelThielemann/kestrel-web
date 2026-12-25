import type { Router } from 'vue-router'
import type { Question } from '../../composables/useConfirmQuestion'
import { replyToQuestion } from './answer-question'

/** Tries to move to another page, answers the question with no and returns it. */
export async function leaveAndStay(router: Router): Promise<Question> {
  const moved = router.push('/elsewhere')
  const question = await replyToQuestion(false)
  await moved
  return question
}

/** Whether closing the tab now would make the browser warn. */
export function tabCloseWarns(): boolean {
  const event = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(event)
  return event.defaultPrevented
}
