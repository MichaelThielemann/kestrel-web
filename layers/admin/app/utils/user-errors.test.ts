import { describe, expect, it } from 'vitest'
import { userErrorMessage } from './user-errors'

const t = (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key)

const serverError = (lead: string) => `error.detail:${JSON.stringify({ lead, detail: 'reason.serverError' })}`

describe('userErrorMessage', () => {
  it('names the last administrator per operation', () => {
    expect(userErrorMessage(t, 'delete', { status: 409, code: 'LAST_ADMIN', message: 'x' })).toBe(
      'users.lastAdminDelete',
    )
    expect(userErrorMessage(t, 'deactivate', { status: 409, code: 'LAST_ADMIN', message: 'x' })).toBe(
      'users.lastAdminDeactivate',
    )
    expect(userErrorMessage(t, 'update', { status: 409, code: 'LAST_ADMIN', message: 'x' })).toBe(
      'users.lastAdminRoles',
    )
  })

  it('translates a taken username', () => {
    expect(userErrorMessage(t, 'update', { status: 409, code: 'CONFLICT', message: 'username already exists' })).toBe(
      'users.nameTaken',
    )
  })

  it('translates a vanished user', () => {
    expect(userErrorMessage(t, 'update', { status: 404, code: 'NOT_FOUND', message: 'user not found' })).toBe(
      'users.notFound',
    )
  })

  it('translates the self-protection of delete and deactivate', () => {
    expect(
      userErrorMessage(t, 'delete', { status: 400, code: 'VALIDATION', message: 'you cannot delete yourself' }),
    ).toBe('users.cannotDeleteSelf')
    expect(
      userErrorMessage(t, 'deactivate', { status: 400, code: 'VALIDATION', message: 'you cannot deactivate yourself' }),
    ).toBe('users.cannotDeactivateSelf')
  })

  it("translates the refusal to reset the caller's own second factor or issue them an enrollment code", () => {
    expect(
      userErrorMessage(t, 'resetFactor', {
        status: 400,
        code: 'VALIDATION',
        message: 'you cannot end your own sessions through a route that acts on another user',
        step: 'authn.endSessions',
      }),
    ).toBe('users.cannotResetOwnFactor')
    expect(
      userErrorMessage(t, 'issueEnrollmentCode', {
        status: 400,
        code: 'VALIDATION',
        message: 'you cannot reset your own second factor',
        step: 'mfa.reset',
      }),
    ).toBe('users.cannotResetOwnFactor')
    expect(userErrorMessage(t, 'resetFactor', { status: 500, code: 'INTERNAL', message: '' })).toEqual({
      message: serverError('users.resetSecondFactorFailed'),
      fix: 'reason.details.editor',
    })
    expect(userErrorMessage(t, 'issueEnrollmentCode', { status: 500, code: 'INTERNAL', message: '' })).toEqual({
      message: serverError('users.issueEnrollmentCodeFailed'),
      fix: 'reason.details.editor',
    })
  })

  it('names what failed and whom to ask, without the English message of the backend, for every other failure', () => {
    expect(
      userErrorMessage(t, 'update', {
        status: 400,
        code: 'VALIDATION',
        message: 'users: username or roles is required',
      }),
    ).toEqual({ message: 'users.saveFailed', fix: 'reason.details.editor', unworded: 'all' })
    expect(userErrorMessage(t, 'password', { status: 400, code: 'VALIDATION', message: 'password too short' })).toEqual(
      { message: 'users.saveFailed', fix: 'reason.details.editor', unworded: 'all' },
    )
    expect(userErrorMessage(t, 'activate', { status: 500, code: 'INTERNAL', message: '' })).toEqual({
      message: serverError('users.toggleFailed'),
      fix: 'reason.details.editor',
    })
  })

  it('never reads a status of an answer no server gave as a verdict of kestrel', () => {
    expect(
      userErrorMessage(t, 'delete', { status: 400, code: 'INTERNAL', message: 'Request failed', reached: false }),
    ).toBe('users.deleteFailed')
    expect(
      userErrorMessage(t, 'reassign', { status: 404, code: 'INTERNAL', message: 'Request failed', reached: false }),
    ).toBe('users.deleteFailed')
    expect(
      userErrorMessage(t, 'update', { status: 404, code: 'INTERNAL', message: 'Request failed', reached: false }),
    ).toBe('users.saveFailed')
  })

  it('names the role names the backend does not know instead of its raw validation text', () => {
    const failure = {
      status: 400,
      code: 'VALIDATION',
      message: 'authz.validateRoles:roles: unknown role name(s)',
      step: 'authz.validateRoles:roles',
      details: { unknown: ['typo', 'guest'] },
    }
    expect(userErrorMessage(t, 'update', failure)).toBe('users.unknownRoles_other:{"names":"typo, guest"}')
  })

  it('says which roles nobody could give any more, with a fix of its own', () => {
    const refused = (roles: string[]) => ({ status: 409, code: 'LAST_GRANTOR', message: 'x', details: { roles } })
    const lead = (operation: string, detail: string) => `error.detail:${JSON.stringify({ lead: operation, detail })}`
    expect(userErrorMessage(t, 'delete', refused(['admin']))).toEqual({
      message: lead('users.deleteFailed', 'users.lastGrantor_one:{"roles":"admin"}'),
      fix: 'users.lastGrantor.fix_one',
    })
    expect(userErrorMessage(t, 'deactivate', refused(['admin', 'chef']))).toEqual({
      message: lead('users.toggleFailed', 'users.lastGrantor_other:{"roles":"admin, chef"}'),
      fix: 'users.lastGrantor.fix_other',
    })
  })
})
