import { getCurrentScope, onScopeDispose, shallowRef } from 'vue'
import type { ListedPlace } from '../utils/place-parts'

/** A question before something is lost, or before a step with an effect that is easily missed: what is asked, what follows, and what the two buttons do. */
export interface Question {
  title: string
  /** The file or folder name the title holds, which gets no added hyphen. */
  file?: string
  text?: string
  /** What follows, where it is worth a warning; each entry is a paragraph, or a list of places with what happens there. */
  warning?: readonly (string | readonly ListedPlace[])[]
  /** What to do instead, below the warning. */
  fix?: string
  confirm: string
  keep?: string
  /** Nothing is lost, so the confirming button is not marked as dangerous. */
  harmless?: boolean
  /** The words where the answer signs out, which `title` and `confirm` do not say. */
  signOut?: { title: string; confirm: string }
}

interface OpenQuestion {
  question: Question
  settle: (yes: boolean) => void
}

const open = shallowRef<OpenQuestion | null>(null)
let asked = 0

/** The question on screen and a number that changes with each new one, for the one dialog that shows it. */
export function currentQuestion(): { question: Question; number: number } | null {
  return open.value === null ? null : { question: open.value.question, number: asked }
}

/** Answers the question on screen; does nothing when none is open. */
export function answerQuestion(yes: boolean): void {
  const pending = open.value
  if (pending === null) return
  open.value = null
  pending.settle(yes)
}

/**
 * Asks a question and says whether it was confirmed. Only one question is open at a time: another one asked
 * meanwhile is answered with no, so that nothing it guards is lost.
 */
export function askQuestion(question: Question): Promise<boolean> {
  if (open.value !== null) return Promise.resolve(false)
  return new Promise((resolve) => {
    asked += 1
    open.value = { question, settle: resolve }
  })
}

/** Asks through `askQuestion` for one component or composable; its open question is answered with no once that is gone. */
export function useConfirmQuestion(): (question: Question) => Promise<boolean> {
  const own = new Set<Question>()
  if (getCurrentScope()) {
    onScopeDispose(() => {
      if (open.value !== null && own.has(open.value.question)) answerQuestion(false)
    })
  }
  return async (question) => {
    own.add(question)
    try {
      return await askQuestion(question)
    } finally {
      own.delete(question)
    }
  }
}
