import { describe, expect, it } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import type { Translate } from '../actions/types'
import * as questions from './questions'

const t: Translate = (key) => (en as Record<string, string>)[key] ?? key

describe('what a question before leaving asks', () => {
  it('is not styled as a loss where an upload resumes later', () => {
    expect(questions.importUploadQuestion(t).harmless).toBe(true)
  })

  it('stays styled as a loss everywhere else', () => {
    for (const question of [
      questions.uploadQuestion(t),
      questions.fileReplaceQuestion(t),
      questions.pickerUploadQuestion(t),
      questions.recoveryCodesQuestion(t),
      questions.enrollmentCodeQuestion(t),
      questions.cropQuestion(t),
      questions.changesQuestion(t),
    ])
      expect(question.harmless).toBeUndefined()
  })

  it('says that a running export goes on, and that leaving the page is what is asked', () => {
    const question = questions.exportQuestion(t, { running: true, leaving: true })

    expect(question.text).toBe(
      'The export keeps running after you leave. Its file can no longer be reached here afterwards, and a new export can only start once this one is done.',
    )
    expect(question.confirm).toBe('Leave the page')
  })

  it('keeps the text of a finished export, and its button where no page is left', () => {
    expect(questions.exportQuestion(t).confirm).toBe(en['ask.export.confirm'])
    expect(questions.exportQuestion(t, { leaving: true }).text).toBe(en['ask.export.text'])
  })
})
