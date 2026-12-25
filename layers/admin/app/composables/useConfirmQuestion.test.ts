import { effectScope } from 'vue'
import { afterEach, describe, expect, it } from 'vitest'
import { answerQuestion, askQuestion, currentQuestion, useConfirmQuestion } from './useConfirmQuestion'

const question = (title: string) => ({ title, text: 'lost', confirm: 'discard' })

afterEach(() => answerQuestion(false))

describe('askQuestion', () => {
  it('resolves with the answer and closes the question', async () => {
    const asked = askQuestion(question('a'))
    expect(currentQuestion()?.question.title).toBe('a')

    answerQuestion(true)

    await expect(asked).resolves.toBe(true)
    expect(currentQuestion()).toBeNull()
  })

  it('answers a second question with no while the first stays open', async () => {
    const first = askQuestion(question('a'))
    const number = currentQuestion()?.number

    await expect(askQuestion(question('b'))).resolves.toBe(false)

    expect(currentQuestion()?.question.title).toBe('a')
    expect(currentQuestion()?.number).toBe(number)
    answerQuestion(true)
    await expect(first).resolves.toBe(true)
  })

  it('numbers each question, so that the dialog is built anew for it', () => {
    void askQuestion(question('a'))
    const first = currentQuestion()?.number
    answerQuestion(false)
    void askQuestion(question('a'))

    expect(currentQuestion()?.number).not.toBe(first)
  })
})

describe('useConfirmQuestion', () => {
  it('answers its open question with no once its scope is disposed', async () => {
    const scope = effectScope()
    const ask = scope.run(() => useConfirmQuestion())
    if (!ask) throw new Error('no scope')
    const asked = ask(question('a'))

    scope.stop()

    await expect(asked).resolves.toBe(false)
    expect(currentQuestion()).toBeNull()
  })

  it('leaves the question of another scope open', async () => {
    const scope = effectScope()
    scope.run(() => useConfirmQuestion())
    const asked = askQuestion(question('a'))

    scope.stop()

    expect(currentQuestion()).not.toBeNull()
    answerQuestion(true)
    await expect(asked).resolves.toBe(true)
  })
})
