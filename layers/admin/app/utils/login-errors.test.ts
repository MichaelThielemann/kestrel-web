import { plainText } from './display-text'
import { describe, expect, it } from 'vitest'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import { isWrongCurrentPassword, isWrongPassword, reauthErrorMessage, signInErrorMessage } from './login-errors'

const t = (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key)
const id = (value: string) => ({ text: t('error.idSegment', { id: value }), errorId: value })

const serverError = (lead: string) => `error.detail:${JSON.stringify({ lead, detail: 'reason.serverError' })}`

describe('signInErrorMessage', () => {
  it('names wrong credentials and a wrong code without a reference', () => {
    const refused = new ApiError(
      401,
      'invalid credentials',
      'UNAUTHENTICATED',
      false,
      undefined,
      undefined,
      undefined,
      { requestId: 'a1b2c3d4e5f6' },
    )
    expect(signInErrorMessage(t, refused)).toBe('login.invalid')
    expect(signInErrorMessage(t, refused, '123456')).toBe('secondFactor.invalid')
  })

  it('gives a stranger nothing of what the server said, which could tell whether an account exists', () => {
    expect(
      signInErrorMessage(t, new ApiError(400, 'authn.verifyUser:id: user is not active', 'VALIDATION', false)),
    ).toBe('login.error')
  })

  it('names too many attempts', () => {
    expect(signInErrorMessage(t, new ApiError(429, 'slow down', 'RATE_LIMITED'))).toEqual({
      message: 'login.tooMany',
      fix: 'login.tooMany.fix',
    })
  })

  it('says that the server was busy and when to try again', () => {
    const busy = new ApiError(503, 'request body not accepted', 'TRANSIENT', true, 'r1', undefined, {
      reason: 'body-budget',
      pot: 'json',
      retryAfterSeconds: 5,
    })
    expect(signInErrorMessage(t, busy)).toMatchObject({ message: 'login.busy', fix: 'reason.server.body-budget.fix' })
  })

  it('names the HTTP status and the error id of any other answer', () => {
    const failed = new ApiError(500, 'boom', 'INTERNAL', false, undefined, undefined, undefined, {
      requestId: 'a1b2c3d4e5f6',
    })
    expect(signInErrorMessage(t, failed)).toEqual({
      message: serverError('login.error'),
      fix: 'reason.details.editor',
      technical: [id('a1b2c3d4e5f6')],
    })
  })

  it('says that a sign-in without an answer did not reach the server, with its error id', () => {
    const unanswered = Object.assign(new Error('[POST] "/admin/api/auth/login": <no response> Failed to fetch'), {
      name: 'FetchError',
      options: { headers: new Headers({ 'x-request-id': '0a0b0c0d0e0f' }) },
    })
    expect(signInErrorMessage(t, unanswered)).toMatchObject({ technical: [id('0a0b0c0d0e0f')] })
    expect(plainText(signInErrorMessage(t, unanswered))).toContain('error.unreached')
  })
})

describe('reauthErrorMessage', () => {
  it('names a wrong password that kestrel refused without a reference', () => {
    expect(
      reauthErrorMessage(
        t,
        new ApiError(400, 'authn/multi: password is wrong', 'VALIDATION', false, undefined, undefined, undefined, {
          requestId: 'a1b2c3d4e5f6',
        }),
      ),
    ).toBe('reauth.wrong')
  })

  it('never reads a 400 a proxy wrote in front of the server as a wrong password', () => {
    const refused = new ApiError(400, 'Request failed', 'INTERNAL', false, undefined, undefined, undefined, {
      requestId: 'f0e1d2c3b4a5',
      reached: false,
    })
    expect(reauthErrorMessage(t, refused)).toMatchObject({ technical: [id('f0e1d2c3b4a5')] })
    expect(plainText(reauthErrorMessage(t, refused))).toContain('error.refusedInFront')
  })

  it('names what failed, the status and the error id of any other answer', () => {
    const failed = new ApiError(500, '', 'INTERNAL', false, undefined, undefined, undefined, {
      requestId: 'a1b2c3d4e5f6',
    })
    expect(reauthErrorMessage(t, failed)).toEqual({
      message: serverError('reauth.failed'),
      fix: 'reason.details.editor',
      technical: [id('a1b2c3d4e5f6')],
    })
  })
})

describe('isWrongPassword', () => {
  it('is true for a 400 kestrel answered and false for a proxy page or another status', () => {
    expect(isWrongPassword(new ApiError(400, 'authn/multi: password is wrong', 'VALIDATION', false))).toBe(true)
    expect(
      isWrongPassword(
        new ApiError(400, 'Request failed', 'INTERNAL', false, undefined, undefined, undefined, { reached: false }),
      ),
    ).toBe(false)
    expect(isWrongPassword(new ApiError(500, 'boom', 'INTERNAL', false))).toBe(false)
  })
})

describe('isWrongCurrentPassword', () => {
  it('is true only for the validation refusal that names the current password', () => {
    expect(
      isWrongCurrentPassword(new ApiError(400, 'authn/multi: current password is wrong', 'VALIDATION', false)),
    ).toBe(true)
    expect(
      isWrongCurrentPassword(
        new ApiError(400, 'authn/multi: password must be at least 12 characters', 'VALIDATION', false),
      ),
    ).toBe(false)
    expect(
      isWrongCurrentPassword(
        new ApiError(
          400,
          'authn/multi: current password is wrong',
          'VALIDATION',
          false,
          undefined,
          undefined,
          undefined,
          { reached: false },
        ),
      ),
    ).toBe(false)
    expect(isWrongCurrentPassword(new ApiError(500, 'current password is wrong', 'INTERNAL', false))).toBe(false)
  })
})
