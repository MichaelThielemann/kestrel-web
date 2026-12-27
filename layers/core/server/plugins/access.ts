import type { BlockList } from 'node:net'
import { clientIpResolver, forwardingWarner, type ClientAddress, type PeerRequest } from '@michaelthielemann/kestrel'
import { sessionCookieName } from '@michaelthielemann/kestrel-contracts/helpers/session'
import { pipelines } from '#kestrel/consumer-pipelines'
import config from '~~/kestrel.config'
import {
  anonymousMediaList,
  clientIpOptions,
  listEntries,
  openAdminWarning,
  parseAllowlist,
  type ClientAddressPolicy,
  type ProbeAccess,
} from '../utils/ip-allowlist'
import type { ProbeDetails } from '../utils/probe-details'
import { secureCookies } from '../../pipelines/ratelimit-buckets'
import logger from '#kestrel/consumer-logger'
import { textOf } from '../../text-of'

/** Whether a `site` request from outside the set `admin` list keeps `Authorization` and the session cookie: `admin` strips them, `all` keeps them. */
export type SiteCredentials = 'admin' | 'all'

export interface AccessLists {
  admin: BlockList | null
  site: BlockList | null
  policy: ClientAddressPolicy
  probes: ProbeAccess
  probeDetails: ProbeDetails
  siteCredentials: SiteCredentials
  stripSiteCredentials?: string
  anonymousMediaList: boolean
  resolve: (req: PeerRequest) => ClientAddress
  warnForwarding?: (peer: string | undefined, client?: ClientAddress) => void
}

const DEFAULT_POLICY: ClientAddressPolicy = { trustProxy: false, proxyHops: 1, trustedHeader: '', trustedProxies: [] }

let lists: AccessLists = {
  admin: null,
  site: null,
  policy: DEFAULT_POLICY,
  probes: 'listed',
  probeDetails: 'admin',
  siteCredentials: 'admin',
  anonymousMediaList: false,
  resolve: clientIpResolver(clientIpOptions(DEFAULT_POLICY)),
}

export function accessLists(): AccessLists {
  return lists
}

/** Who reads the details of probe and boot-failure answers; `all` under `nuxt dev`, where the access lists are not enforced either. */
export function probeDetailsSetting(): ProbeDetails {
  return import.meta.dev ? 'all' : lists.probeDetails
}

function choice<T extends string>(
  name: string,
  value: unknown,
  allowed: readonly [T, ...T[]],
  fallback: T = allowed[0],
): T {
  const text = textOf(value ?? '').trim()
  if (text === '') return fallback
  const found = allowed.find((option) => option === text)
  if (found === undefined)
    throw new Error(
      `ip allowlist: ${name} must be one of ${allowed.map((option) => JSON.stringify(option)).join(', ')}, got ${JSON.stringify(value)}`,
    )
  return found
}

export default defineNitroPlugin(() => {
  const access = useRuntimeConfig().kestrel.access
  const proxyHops = Number(access.proxyHops)
  if (!Number.isInteger(proxyHops) || proxyHops < 1)
    throw new Error(`ip allowlist: proxyHops must be a positive integer, got ${JSON.stringify(access.proxyHops)}`)
  const policy: ClientAddressPolicy = {
    trustProxy: access.trustProxy === true,
    proxyHops,
    trustedHeader: String(access.trustedHeader ?? '')
      .trim()
      .toLowerCase(),
    trustedProxies: listEntries(String(access.trustedProxies ?? '')),
  }
  const forwardingVariables =
    !policy.trustProxy && policy.trustedHeader === ''
      ? 'NUXT_KESTREL_ACCESS_TRUST_PROXY or NUXT_KESTREL_ACCESS_TRUSTED_HEADER'
      : 'NUXT_KESTREL_ACCESS_TRUSTED_PROXIES'
  const warnForwarding = forwardingWarner((message) =>
    logger.warn?.(`ip allowlist: ${message} (${forwardingVariables})`),
  )
  const probes = choice('probes', access.probes, ['listed', 'minimal'] as const)
  const probeDetails = choice('probeDetails', access.probeDetails, ['all', 'admin'] as const, 'admin')
  const siteCredentials = choice('siteCredentials', access.siteCredentials, ['admin', 'all'] as const)
  const stripSiteCredentials =
    siteCredentials === 'admin' ? sessionCookieName(secureCookies(config.modules)) : undefined
  lists = {
    admin: parseAllowlist(access.admin),
    site: parseAllowlist(access.site),
    policy,
    probes,
    probeDetails,
    siteCredentials,
    ...(stripSiteCredentials === undefined ? {} : { stripSiteCredentials }),
    anonymousMediaList: anonymousMediaList(config.modules),
    resolve: clientIpResolver(clientIpOptions(policy)),
    warnForwarding,
  }
  const open = openAdminWarning({ admin: lists.admin, dev: import.meta.dev, modules: config.modules, pipelines })
  if (open !== undefined) logger.warn?.(open)
  if (process.env.NITRO_UNIX_SOCKET && !policy.trustProxy && policy.trustedHeader === '') {
    logger.warn?.(
      'ip allowlist: listening on a Unix socket without trustProxy or trustedHeader; no request has a client address, so rate limits share one key and a set allowlist refuses every request',
    )
  }
})
