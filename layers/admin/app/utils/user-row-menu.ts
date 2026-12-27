import type { User } from '#kestrel-admin/types/api'
import type { IconName } from './icons'
import type { Translate } from '../actions/types'
import type { CapabilityResolver } from './capabilities'

export interface UserRowMenuItem {
  label: string
  value: string
  icon: IconName
  danger?: boolean
  disabled?: boolean
  hint?: string
}

export interface UserRowMenuContext {
  self: boolean
  /** Whether the user has a set-up second factor; absent when the instance has none to reset. Without one the menu offers a new enrollment code instead of a reset. */
  secondFactor?: boolean
  capabilities: CapabilityResolver
  t: Translate
}

/** The row action menu of one user, restricted to what the caller's capabilities allow; an account the server says the caller may not change gets only the view of it. */
export function userRowMenu(user: User, ctx: UserRowMenuContext): UserRowMenuItem[] {
  const items: UserRowMenuItem[] = []
  if (ctx.capabilities.has('updateUser')) {
    items.push({ value: 'edit', icon: 'pencil', label: ctx.t('users.editShort') })
  }
  if (ctx.capabilities.has(user.active ? 'deactivateUser' : 'activateUser')) {
    items.push({
      value: 'toggle',
      icon: user.active ? 'ban' : 'circle-check',
      label: user.active ? ctx.t('users.deactivate') : ctx.t('users.activate'),
      disabled: user.active && ctx.self,
    })
  }
  if (ctx.secondFactor !== undefined && ctx.capabilities.has('resetSecondFactor')) {
    items.push({
      value: 'resetFactor',
      icon: 'lock',
      label: ctx.secondFactor ? ctx.t('users.resetSecondFactor') : ctx.t('users.issueEnrollmentCode'),
      disabled: ctx.self,
    })
  }
  if (ctx.capabilities.has('deleteUser')) {
    items.push({ value: 'delete', icon: 'trash', label: ctx.t('common.delete'), danger: true, disabled: ctx.self })
  }
  if (items.length > 0 && user._changeable === false)
    return [{ value: 'edit', icon: 'eye', label: ctx.t('users.viewShort'), hint: ctx.t('users.beyondRightsHint') }]
  return items
}
