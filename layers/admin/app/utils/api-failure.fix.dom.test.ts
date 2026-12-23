import { afterEach, describe, expect, it } from 'vitest'
import { failureDisplay } from './api-failure'
import { holdSystemManager } from './reason-text'

const t = (key: string) => key

afterEach(() => holdSystemManager(false))

describe('the fix of a request refused twice for another account', () => {
  it.each([
    [true, 'account.write.refusedFix'],
    [false, 'account.write.refusedFixAsk'],
  ])('depends on whether the account may manage the system (%s)', (manages, fix) => {
    holdSystemManager(manages)

    expect(failureDisplay(t, 'what happened', { status: 400, code: 'ACCOUNT_REFUSED' })).toMatchObject({ fix })
  })
})
