import { describe, expect, it } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { User } from '#kestrel-admin/types/api'
import type { CapabilityResolver } from './capabilities'
import { userRowMenu } from './user-row-menu'

const user: User = { id: 'u1', username: 'author', roles: ['editor'], active: true, createdAt: 0, _changeable: true }
const t = (key: string) => key

function resolverWith(pipelines: string[]): CapabilityResolver {
  return {
    has: (pipeline) => pipelines.includes(pipeline),
    route: () => {
      throw new Error('not used')
    },
    hasPipeline: (name) => pipelines.includes(name),
    pipelineRoute: () => {
      throw new Error('not used')
    },
    hasVerb: () => false,
    verbRoute: () => {
      throw new Error('not used')
    },
    maxLimit: () => undefined,
    verbMaxLimit: () => undefined,
  }
}

describe('userRowMenu', () => {
  it('offers no delete entry without the deleteUser capability', () => {
    const items = userRowMenu(user, { self: false, capabilities: resolverWith(['updateUser', 'deactivateUser']), t })
    expect(items.map((i) => i.value)).toEqual(['edit', 'toggle'])
  })

  it('offers delete with it, named like the delete entry of every other list', () => {
    const items = userRowMenu(user, {
      self: false,
      capabilities: resolverWith(['updateUser', 'deactivateUser', 'deleteUser']),
      t,
    })
    expect(items.map((i) => i.value)).toEqual(['edit', 'toggle', 'delete'])
    expect(items.at(-1)?.label).toBe('common.delete')
  })

  it("disables delete and deactivate for the caller's own row", () => {
    const items = userRowMenu(user, {
      self: true,
      capabilities: resolverWith(['updateUser', 'deactivateUser', 'deleteUser']),
      t,
    })
    expect(items.find((i) => i.value === 'toggle')?.disabled).toBe(true)
    expect(items.find((i) => i.value === 'delete')?.disabled).toBe(true)
  })

  it('offers activate instead of deactivate for an inactive user, gated by its own capability', () => {
    const inactive: User = { ...user, active: false }
    const items = userRowMenu(inactive, { self: false, capabilities: resolverWith(['activateUser']), t })
    expect(items).toEqual([{ value: 'toggle', icon: 'circle-check', label: 'users.activate', disabled: false }])
  })

  it('offers nothing when no user-management capability is present', () => {
    const items = userRowMenu(user, { self: false, capabilities: resolverWith([]), t })
    expect(items).toEqual([])
  })

  it("offers to reset the second factor of a user who has one, and never on the caller's own row", () => {
    const capabilities = resolverWith(['resetSecondFactor'])
    expect(userRowMenu(user, { self: false, capabilities, t, secondFactor: true })).toEqual([
      { value: 'resetFactor', icon: 'lock', label: 'users.resetSecondFactor', disabled: false },
    ])
    expect(userRowMenu(user, { self: true, capabilities, t, secondFactor: true })[0]?.disabled).toBe(true)
  })

  it('offers a new enrollment code to a user without a second factor, so a lost or mistyped code can be replaced', () => {
    const capabilities = resolverWith(['resetSecondFactor'])
    expect(userRowMenu(user, { self: false, capabilities, t, secondFactor: false })).toEqual([
      { value: 'resetFactor', icon: 'lock', label: 'users.issueEnrollmentCode', disabled: false },
    ])
    expect(userRowMenu(user, { self: true, capabilities, t, secondFactor: false })[0]?.disabled).toBe(true)
  })

  it('offers neither without the factor list or without the reset capability', () => {
    expect(userRowMenu(user, { self: false, capabilities: resolverWith(['resetSecondFactor']), t })).toEqual([])
    expect(userRowMenu(user, { self: false, capabilities: resolverWith([]), t, secondFactor: false })).toEqual([])
  })

  it('offers only a view of an account the server says the caller may not change, and says why', () => {
    const items = userRowMenu(
      { ...user, _changeable: false },
      {
        self: false,
        secondFactor: true,
        capabilities: resolverWith(['updateUser', 'deactivateUser', 'deleteUser', 'resetSecondFactor']),
        t,
      },
    )
    expect(items).toEqual([{ value: 'edit', icon: 'eye', label: 'users.viewShort', hint: 'users.beyondRightsHint' }])
  })

  it('offers every action where the answer does not say whether the account may be changed', () => {
    const { _changeable, ...older } = user
    const items = userRowMenu(boundaryCast<User>(older, 'json'), {
      self: false,
      capabilities: resolverWith(['updateUser', 'deactivateUser', 'deleteUser']),
      t,
    })
    expect(items.map((i) => i.value)).toEqual(['edit', 'toggle', 'delete'])
  })
})
