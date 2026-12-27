import type { AutoRedirect } from '#kestrel-admin/types/api'
import type { FailureParts } from './display-text'
import type { IconName } from './icons'
import type { NoticeTone } from './notice-icon'

type Translate = (key: string, params?: Record<string, unknown>) => string

interface LeftOut {
  key: string
  tone: NoticeTone
  fix?: string
}

const WAITING: Readonly<Partial<Record<string, string>>> = {
  'not-delivered': 'redirects.auto.waiting.notDelivered',
  'still-answered': 'redirects.auto.waiting.stillAnswered',
  'target-redirected': 'redirects.auto.waiting.targetRedirected',
} satisfies Record<NonNullable<AutoRedirect['waiting']>, string>

const LEFT_OUT: Readonly<Partial<Record<string, LeftOut>>> = {
  wildcard: { key: 'redirects.auto.leftOut.wildcard', tone: 'warning' },
  'reserved-path': { key: 'redirects.auto.leftOut.reservedPath', tone: 'info' },
  'rule-on-from': { key: 'redirects.auto.leftOut.ruleOnFrom', tone: 'info' },
  'rule-on-to': { key: 'redirects.auto.leftOut.ruleOnTo', tone: 'warning', fix: 'redirects.auto.leftOut.ruleOnTo.fix' },
} satisfies Record<NonNullable<AutoRedirect['leftOut']>, LeftOut>

const UNWORDED = 'redirects.auto.unpublished'

/** What a list says about an automatic redirect that does not lead to its target. */
export interface AutoRedirectNote {
  tone: NoticeTone
  icon?: IconName
  text: FailureParts
}

/**
 * Why the published list does not lead `item` to its target; `null` when it does. The clock marks what ends by itself, a
 * warning that visitors find nothing at the old address. The fix is named only to an account that `canChangeRules`, and
 * a reason the admin has no words for says only that the redirect is not published.
 */
export function autoRedirectNote(t: Translate, item: AutoRedirect, canChangeRules: boolean): AutoRedirectNote | null {
  if (item.waiting !== undefined)
    return { tone: 'info', icon: 'clock', text: { message: t(WAITING[item.waiting] ?? UNWORDED) } }
  if (item.leadsTo !== undefined)
    return { tone: 'info', icon: 'clock', text: { message: t('redirects.auto.leadsTo', { path: item.leadsTo }) } }
  if (item.leftOut === undefined) return null
  const { key, tone, fix }: LeftOut = LEFT_OUT[item.leftOut] ?? { key: UNWORDED, tone: 'info' }
  return {
    tone,
    text: {
      message: t(key, { rule: item.rule ?? '' }),
      ...(fix !== undefined && canChangeRules ? { fix: t(fix, { to: item.to }) } : {}),
    },
  }
}

/** The text that asks before `item` is removed, as what a visitor finds at the old address differs with its state. */
export function redirectRemovalQuestion({ waiting, leftOut }: AutoRedirect): string {
  if (waiting === 'still-answered') return 'redirects.auto.confirmStillAnswered'
  if (waiting === undefined && leftOut === undefined) return 'redirects.auto.confirm'
  return waiting === undefined || WAITING[waiting] === undefined
    ? 'redirects.auto.confirmUnpublished'
    : 'redirects.auto.confirmWaiting'
}
