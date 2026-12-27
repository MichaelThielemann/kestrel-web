import type { ApiErrorDetails, RedirectRuleReason } from '#kestrel-admin/types/api'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { boundaryCast } from '#kestrel/cast'
import type { CatalogKey } from '../i18n/define'

export type RedirectRuleField = 'from' | 'to' | 'status'

type Slot = RedirectRuleField | 'list'

interface Wording {
  key: CatalogKey
  withoutPath?: CatalogKey
  fix: CatalogKey
}

const WORDING: Record<RedirectRuleReason, Partial<Record<Slot, Wording>>> = {
  blank: {
    from: { key: 'redirects.reason.from.blank', fix: 'redirects.reason.blank.fix' },
    to: { key: 'redirects.reason.to.blank', fix: 'redirects.reason.blank.fix' },
  },
  'only-slashes': {
    from: { key: 'redirects.reason.onlySlashes', fix: 'redirects.reason.onlySlashes.fix' },
    to: { key: 'redirects.reason.onlySlashes', fix: 'redirects.reason.onlySlashes.fix' },
  },
  'too-long': { from: { key: 'redirects.reason.from.tooLong', fix: 'redirects.reason.from.tooLong.fix' } },
  'scheme-or-host': {
    from: { key: 'redirects.reason.from.schemeOrHost', fix: 'redirects.reason.from.schemeOrHost.fix' },
  },
  'query-or-fragment': {
    from: { key: 'redirects.reason.from.queryOrFragment', fix: 'redirects.reason.from.queryOrFragment.fix' },
  },
  'control-characters': {
    from: { key: 'redirects.reason.from.controlCharacters', fix: 'redirects.reason.controlCharacters.fix' },
    to: { key: 'redirects.reason.to.controlCharacters', fix: 'redirects.reason.controlCharacters.fix' },
  },
  backslash: {
    from: { key: 'redirects.reason.from.backslash', fix: 'redirects.reason.backslash.fix' },
    to: { key: 'redirects.reason.to.backslash', fix: 'redirects.reason.backslash.fix' },
  },
  'dot-segments': { from: { key: 'redirects.reason.from.dotSegments', fix: 'redirects.reason.from.dotSegments.fix' } },
  'adjacent-double-wildcards': {
    from: {
      key: 'redirects.reason.from.adjacentDoubleWildcards',
      fix: 'redirects.reason.from.adjacentDoubleWildcards.fix',
    },
  },
  'too-many-wildcards': {
    from: { key: 'redirects.reason.from.tooManyWildcards', fix: 'redirects.reason.from.tooManyWildcards.fix' },
  },
  'reserved-path': {
    from: {
      key: 'redirects.reason.from.reservedPath',
      withoutPath: 'redirects.reason.from.reservedPathAny',
      fix: 'redirects.reason.from.reservedPath.fix',
    },
  },
  'protocol-relative': { to: { key: 'redirects.reason.to.protocolRelative', fix: 'redirects.reason.to.address.fix' } },
  'unsupported-scheme': {
    to: { key: 'redirects.reason.to.unsupportedScheme', fix: 'redirects.reason.to.address.fix' },
  },
  'invalid-url': { to: { key: 'redirects.reason.to.invalidUrl', fix: 'redirects.reason.to.address.fix' } },
  'embedded-credentials': {
    to: { key: 'redirects.reason.to.embeddedCredentials', fix: 'redirects.reason.to.embeddedCredentials.fix' },
  },
  'placeholder-in-host': {
    to: { key: 'redirects.reason.to.placeholderInHost', fix: 'redirects.reason.to.placeholderInHost.fix' },
  },
  'placeholder-out-of-range': {
    to: { key: 'redirects.reason.to.placeholderOutOfRange', fix: 'redirects.reason.to.placeholderOutOfRange.fix' },
  },
  'placeholder-syntax': {
    to: { key: 'redirects.reason.to.placeholderSyntax', fix: 'redirects.reason.to.placeholderSyntax.fix' },
  },
  'automatic-redirect-loop': {
    to: {
      key: 'redirects.reason.to.automaticRedirectChain',
      withoutPath: 'redirects.reason.to.automaticRedirectChainAny',
      fix: 'redirects.reason.to.chain.fix',
    },
  },
  'redirect-loop': {
    to: {
      key: 'redirects.reason.to.redirectLoop',
      withoutPath: 'redirects.reason.to.redirectLoopAny',
      fix: 'redirects.reason.to.chain.fix',
    },
  },
  'invalid-status': {
    status: { key: 'redirects.reason.status.invalidStatus', fix: 'redirects.reason.status.invalidStatus.fix' },
  },
  'not-a-list': { list: { key: 'redirects.reason.notAList', fix: 'redirects.reason.notAList.fix' } },
  'too-many-rules': { list: { key: 'redirects.reason.tooManyRules', fix: 'redirects.reason.tooManyRules.fix' } },
  'too-complex': { list: { key: 'redirects.reason.tooComplex', fix: 'redirects.reason.tooComplex.fix' } },
}

function isReason(value: string): value is RedirectRuleReason {
  return Object.hasOwn(WORDING, value)
}

function isField(value: unknown): value is RedirectRuleField {
  return value === 'from' || value === 'to' || value === 'status'
}

/** The structured details of a rejected redirect rule as far as they have the documented shape; null without a reason. */
export function redirectRuleDetails(
  details: ApiErrorDetails | undefined,
): { row?: number; field?: RedirectRuleField; reason: string; path?: string } | null {
  if (typeof details?.reason !== 'string' || details.reason === '') return null
  const { row, field, path } = details
  return {
    ...(typeof row === 'number' && Number.isInteger(row) && row > 0 ? { row } : {}),
    ...(isField(field) ? { field } : {}),
    reason: details.reason,
    ...(typeof path === 'string' && path !== '' ? { path } : {}),
  }
}

export interface RedirectRuleError {
  /** The 1-based position of the rejected rule; absent when the list as a whole was rejected. */
  row?: number
  field?: RedirectRuleField
  text: string
  fix: string
}

/**
 * The rejection of a redirect rule in the language of `t`, from the `details` of the server's answer. Null when
 * the answer carries no reason, a reason this admin has no wording for, or a reason that does not belong to its field,
 * so that the caller shows the server's own text.
 */
export function redirectRuleError(
  t: (key: string, params?: Record<string, unknown>) => string,
  details: ApiErrorDetails | undefined,
): RedirectRuleError | null {
  const rejection = redirectRuleDetails(details)
  if (!rejection || !isReason(rejection.reason)) return null
  const wording = WORDING[rejection.reason][rejection.field ?? 'list']
  if (!wording) return null
  const { row, field, path } = rejection
  const key = path === undefined ? (wording.withoutPath ?? wording.key) : wording.key
  return {
    ...(row === undefined ? {} : { row }),
    ...(field === undefined ? {} : { field }),
    text: t(key, path === undefined ? undefined : { path }),
    fix: t(wording.fix),
  }
}

/**
 * Where a rejected rule stands: the list of rules and the way into it, empty where the list as a whole was rejected.
 * An answer that names no list leaves `list` out and gives the way by the position and the field of the rule.
 */
export function redirectRulePlace(details: ApiErrorDetails | undefined): { list?: string; path: string[] } {
  const [named] = details?.fields ?? []
  if (named !== undefined) return { list: named.field, path: (named.path ?? '').split('/').slice(2) }
  const { row, field } = redirectRuleDetails(details) ?? {}
  return { path: row === undefined ? [] : [String(row - 1), ...(field === undefined ? [] : [field])] }
}

/** The field of the redirects that holds the rules: the list whose rows have a source and a target. */
export function redirectRuleList(fields: Record<string, SerializedField> | undefined): string | undefined {
  return Object.entries(fields ?? {}).find(([, { type, options }]) => {
    const inRow = boundaryCast<Record<string, unknown>>(options?.fields ?? {}, 'json')
    return type === 'repeater' && 'from' in inRow && 'to' in inRow
  })?.[0]
}
