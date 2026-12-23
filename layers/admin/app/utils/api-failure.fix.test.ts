import { describe, expect, it } from 'vitest'
import { failureDisplay, failureText } from './api-failure'
import { messageOf } from './display-text'

const t = (key: string) => key
const refusal = (code: string) => ({ status: 400, code })

describe('the fix of a write that was not sent', () => {
  it.each([
    ['SIGNED_OUT', 'account.write.signedOutFix'],
    ['ACCOUNT_UNCHECKED', 'account.write.uncheckedFix'],
  ])('stands apart from the message for %s', (code, fix) => {
    const shown = failureDisplay(t, 'what happened', refusal(code))

    expect(messageOf(shown)).toBe('what happened')
    expect(shown).toMatchObject({ fix })
  })

  it.each([
    ['system-manager', 'account.write.refusedFix'],
    ['editor', 'account.write.refusedFixAsk'],
  ])('tells the %s what to do about a request refused twice', (reason, fix) => {
    expect(failureDisplay(t, 'what happened', { ...refusal('ACCOUNT_REFUSED'), details: { reason } })).toMatchObject({ fix })
  })

  it('follows the message where only one line fits', () => {
    expect(failureText(t, 'what happened', refusal('SIGNED_OUT'))).toBe('what happened account.write.signedOutFix')
  })

  it('is not added to other refusals', () => {
    expect(failureDisplay(t, 'no', refusal('FORBIDDEN'))).toBe('no')
  })
})
