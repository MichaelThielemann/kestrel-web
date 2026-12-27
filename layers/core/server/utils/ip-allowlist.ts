import type { IncomingMessage } from 'node:http'
import { BlockList, isIP, Socket } from 'node:net'
import {
  effectiveModuleConfig,
  parseQuery,
  type ClientAddress,
  type ClientIpOptions,
  type PeerRequest,
} from '@michaelthielemann/kestrel'
import { createError, type H3Event } from 'h3'
import { pipelineSteps, type PipelineDefinition } from '@michaelthielemann/kestrel/definePipeline'
import { MFA_MODULE } from '../../pipelines/features/mfa'

export type AccessScope = 'admin' | 'site'

const ADMIN_PATHS = [
  /^\/admin(\/|$)/,
  /^\/api\/admin(\/|$)/,
  /^\/api\/login$/,
  /^\/api\/logout$/,
  /^\/api\/me(\/|$)/,
  /^\/api\/users(\/|$)/,
  /^\/api\/media\/(folders|trash)(\/|$)/,
]
const MEDIA_LIST = /^\/api\/media\/*$/
const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])
const LIST_METHODS = new Set(['GET', 'HEAD'])
const MEDIA_MODULE = '@michaelthielemann/kestrel-media-default'

/** What `accessScope` takes besides the path and the method. */
export interface ScopeContext {
  /** The query string, with or without `?`; read from `path` when it carries one. */
  query?: string
  /** Whether the media module lets an anonymous caller list the whole library (`anonymousList: "all"`). */
  anonymousMediaList?: boolean
}

function namesMediaIds(query: string): boolean {
  const ids = parseQuery(new URLSearchParams(query)).ids
  const values = Array.isArray(ids) ? ids : [ids]
  return values.some((value) => typeof value === 'string' && value.split(',').some((id) => id.trim() !== ''))
}

/**
 * The scope of a request. `admin` takes the admin paths, a write under `/api`, and the signed-in reads of the media
 * library: folders, trash and a list without `ids`, which `media.list` refuses to anonymous callers. Everything else is `site`.
 */
export function accessScope(path: string, method: string, context: ScopeContext = {}): AccessScope {
  const mark = path.indexOf('?')
  const pathname = mark === -1 ? path : path.slice(0, mark)
  const inlineQuery = mark === -1 ? undefined : path.slice(mark + 1)
  if (ADMIN_PATHS.some((pattern) => pattern.test(pathname))) return 'admin'
  if (pathname.startsWith('/api/') && !READ_METHODS.has(method.toUpperCase())) return 'admin'
  const isLibrary = MEDIA_LIST.test(pathname)
  if (
    isLibrary &&
    LIST_METHODS.has(method.toUpperCase()) &&
    context.anonymousMediaList !== true &&
    !namesMediaIds(context.query ?? inlineQuery ?? '')
  )
    return 'admin'
  return 'site'
}

function parseEntry(entry: string): { address: string; prefix: number; family: 'ipv4' | 'ipv6' } {
  const [address, prefixText, ...rest] = entry.split('/')
  const family = isIP(address ?? '')
  if (!address || family === 0 || rest.length > 0) throw new Error(`ip allowlist: invalid entry "${entry}"`)
  const bits = family === 4 ? 32 : 128
  const prefix = prefixText === undefined ? bits : Number(prefixText)
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > bits)
    throw new Error(`ip allowlist: invalid prefix in "${entry}"`)
  return { address, prefix, family: family === 4 ? 'ipv4' : 'ipv6' }
}

export function parseAllowlist(text: string | undefined): BlockList | null {
  const entries = (text ?? '').split(/[\s,]+/).filter((part) => part !== '')
  if (entries.length === 0) return null
  const list = new BlockList()
  for (const entry of entries) {
    const parsed = parseEntry(entry)
    list.addSubnet(parsed.address, parsed.prefix, parsed.family)
  }
  return list
}

export function normalizeAddress(address: string): string {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)
  return mapped?.[1] ?? address
}

function canonicalIpv6(address: string): string {
  try {
    return new URL(`http://[${address}]`).hostname.slice(1, -1)
  } catch {
    return address
  }
}

function ipv6Groups(address: string): number[] | undefined {
  const [head = '', tail, ...rest] = address.split('::')
  if (rest.length > 0) return undefined
  const parse = (part: string): number[] =>
    part === '' ? [] : part.split(':').map((group) => Number.parseInt(group, 16))
  const first = parse(head)
  if (tail === undefined) return first.length === 8 ? first : undefined
  const last = parse(tail)
  const gap = 8 - first.length - last.length
  return gap < 1 ? undefined : [...first, ...Array.from({ length: gap }, () => 0), ...last]
}

/**
 * The network of a client address for a log line: an IPv4 address (an IPv4-mapped IPv6 address included) cut to its
 * `/24`, an IPv6 address to its `/64`, written in CIDR form. `undefined` for a missing or unreadable address.
 */
export function truncateAddress(address: string | undefined): string | undefined {
  if (address === undefined) return undefined
  const normalized = normalizeAddress(address.split('%', 1)[0] ?? '')
  const family = isIP(normalized)
  if (family === 4) return `${normalized.split('.').slice(0, 3).join('.')}.0/24`
  if (family !== 6) return undefined
  const groups = ipv6Groups(canonicalIpv6(normalized))
  if (groups === undefined) return undefined
  if (groups.slice(0, 5).every((group) => group === 0) && groups[5] === 0xffff) {
    const [high = 0, low = 0] = groups.slice(6)
    return `${high >> 8}.${high & 0xff}.${low >> 8}.0/24`
  }
  const network = groups.slice(0, 4).map((group) => group.toString(16))
  while (network.at(-1) === '0') network.pop()
  return `${network.join(':')}::/64`
}

export function isAllowed(list: BlockList | null, address: string | undefined): boolean {
  if (list === null) return true
  if (!address) return false
  const normalized = normalizeAddress(address)
  const family = isIP(normalized)
  if (family === 0) return false
  return list.check(normalized, family === 4 ? 'ipv4' : 'ipv6')
}

/** How the client address of a request is derived: the core's peer policy, with `""` for no trusted header. */
export interface ClientAddressPolicy {
  trustProxy: boolean
  proxyHops: number
  trustedHeader: string
  /** Peers whose forwarding headers count; empty means the core's default, loopback. */
  trustedProxies: string[]
}

/** The `ClientIpOptions` of the core and the h3 adapter for a policy. */
export function clientIpOptions(policy: ClientAddressPolicy): ClientIpOptions {
  const { trustProxy, proxyHops, trustedHeader, trustedProxies } = policy
  return {
    trustProxy,
    proxyHops,
    ...(trustedHeader === '' ? {} : { trustedHeader }),
    ...(trustedProxies.length === 0 ? {} : { trustedProxies }),
  }
}

/** The entries of a comma- or whitespace-separated list, such as `trustedProxies` from the environment. */
export function listEntries(text: string | undefined): string[] {
  return (text ?? '').split(/[\s,]+/).filter((part) => part !== '')
}

/**
 * The path the API adapter routes for a request target: dot segments resolved as a URL parser does, then
 * each segment percent-decoded. Access decisions use it so they see the path the router sees.
 */
export function routedPath(target: string): string {
  const pathname = new URL(target.replace(/^[/\\]+/, '/'), 'http://localhost').pathname
  return pathname
    .split('/')
    .map((segment) => {
      try {
        return decodeURIComponent(segment)
      } catch {
        return segment
      }
    })
    .join('/')
}

function targetQuery(target: string): string {
  return new URL(target.replace(/^[/\\]+/, '/'), 'http://localhost').search
}

/** Whether Nitro made the request in-process (`localFetch` during SSR or a publish) rather than over a connection. */
export function isInProcess(req: Pick<IncomingMessage, 'socket'>): boolean {
  const socket: unknown = req.socket
  return !(socket instanceof Socket) && typeof socket === 'object' && socket !== null && '__unenv__' in socket
}

/**
 * How `guardAccess` answers a probe of `PROBE_PATHS` from outside the `site` list: `listed` refuses it with 403,
 * `minimal` answers it with `{ ok }` or `{ ready }` alone.
 */
export type ProbeAccess = 'listed' | 'minimal'

/** What `guardAccess` checks a request against. */
export interface AccessRules {
  admin: BlockList | null
  site: BlockList | null
  /** The policy `resolve` was compiled from; under `trustProxy` alone it lets a probe without `X-Forwarded-For` be judged by its peer. */
  policy?: ClientAddressPolicy
  /** Default `listed`. */
  probes?: ProbeAccess
  /** Whether anonymous callers may list the whole media library, so the list without `ids` stays in the `site` scope; default `false`. */
  anonymousMediaList?: boolean
  resolve: (req: PeerRequest) => ClientAddress
  /** Told the peer and client address of each request whose forwarding headers were ignored; rate-limits its own output. */
  warnForwarding?: (peer: string | undefined, client?: ClientAddress) => void
  /**
   * The name of the session cookie `guardAccess` removes, together with `Authorization`, from a `site` request whose
   * address the set `admin` list does not admit. Left out, every admitted request keeps both.
   */
  stripSiteCredentials?: string
}

/** The liveness and readiness routes a load balancer or platform probes, often without the proxy's client header. */
export const PROBE_PATHS: ReadonlySet<string> = new Set(['/api/health', '/api/ready'])

const withoutClientHeader = new WeakSet<H3Event>()

/**
 * Whether `guardAccess` admitted this probe for an answer that says no more than up or down: it came without the
 * client header the policy reads and was judged by its peer address, or from outside the `site` list under
 * `probes: "minimal"`.
 */
export function answeredWithoutClientHeader(event: H3Event): boolean {
  return withoutClientHeader.has(event)
}

/**
 * A probe answer cut to its `ok` or `ready` member when `answeredWithoutClientHeader` holds for the request. It does
 * not apply the `probeDetails` setting.
 */
export function probeBody(event: H3Event, body: object, key: 'ok' | 'ready'): object {
  if (!answeredWithoutClientHeader(event)) return body
  const value: unknown = Reflect.get(body, key)
  return { [key]: value }
}

function isProbe(event: H3Event): boolean {
  if (event.method !== 'GET' && event.method !== 'HEAD') return false
  const target = event.node.req.originalUrl ?? event.path
  return PROBE_PATHS.has(target.split('?', 1)[0] ?? '')
}

function lacksForwardedFor(req: PeerRequest, client: ClientAddress, policy: ClientAddressPolicy | undefined): boolean {
  return (
    policy?.trustProxy === true &&
    policy.trustedHeader === '' &&
    client.ip === undefined &&
    req.headers['x-forwarded-for'] === undefined
  )
}

function withoutCookie(header: string, name: string): string {
  return header
    .split(';')
    .map((pair) => pair.trim())
    .filter((pair) => pair !== '' && pair.split('=', 1)[0]?.trim() !== name)
    .join('; ')
}

function stripCredentials(event: H3Event, cookieName: string): void {
  const headers = event.node.req.headers
  delete headers.authorization
  const cookie = headers.cookie === undefined ? undefined : withoutCookie(headers.cookie, cookieName)
  if (cookie === '') delete headers.cookie
  else if (cookie !== undefined) headers.cookie = cookie
  event.headers.delete('authorization')
  if (cookie === undefined || cookie === '') event.headers.delete('cookie')
  else event.headers.set('cookie', cookie)
}

/**
 * Refuses a request with 403 when a trusted proxy sent it without the trusted header, or when its client
 * address is outside the list of its scope. A probe of `PROBE_PATHS` without the trusted header, or under
 * `trustProxy` alone without any `X-Forwarded-For` while the `site` list is set, is judged by its peer address
 * instead and marked for a minimal answer; with `probes: "minimal"` a probe the list refuses is marked too.
 * An admitted `site` request from outside the set `admin` list loses `Authorization` and the session cookie under
 * `stripSiteCredentials`, so it is answered as anonymous. In-process requests pass unchanged.
 */
export function guardAccess(event: H3Event, rules: AccessRules): void {
  const req = event.node.req
  if (isInProcess(req)) return
  const client = rules.resolve(req)
  if (client.forwardingIgnored || client.forwardingUnconfigured)
    rules.warnForwarding?.(req.socket?.remoteAddress, client)
  const target = req.originalUrl ?? event.path
  const scope = accessScope(routedPath(target), event.method, {
    query: targetQuery(target),
    anonymousMediaList: rules.anonymousMediaList === true,
  })
  const list = rules[scope]
  const probe = isProbe(event)
  const byPeer = probe && (client.missingHeader || (list !== null && lacksForwardedFor(req, client, rules.policy)))
  const address = byPeer ? req.socket?.remoteAddress : client.ip
  if ((!client.missingHeader || probe) && isAllowed(list, address)) {
    if (byPeer) withoutClientHeader.add(event)
    if (
      rules.stripSiteCredentials !== undefined &&
      scope === 'site' &&
      rules.admin !== null &&
      !isAllowed(rules.admin, address)
    ) {
      stripCredentials(event, rules.stripSiteCredentials)
    }
    return
  }
  if (probe && rules.probes === 'minimal') {
    withoutClientHeader.add(event)
    return
  }
  throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
}

/** Whether the media module lets an anonymous caller list the whole library: its `anonymousList` is `all`, written or inherited from defaults. */
export function anonymousMediaList(modules: readonly ConfiguredModule[]): boolean {
  const media = modules.find((entry) => entry.use === MEDIA_MODULE)
  const config = media === undefined ? undefined : effectiveModuleConfig(media)
  return typeof config === 'object' && config !== null && 'anonymousList' in config && config.anonymousList === 'all'
}

type ConfiguredModule = Parameters<typeof effectiveModuleConfig>[0] & { use: string }

function secondFactorActive(
  modules: readonly ConfiguredModule[],
  pipelines: readonly Pick<PipelineDefinition, 'name' | 'steps'>[],
): boolean {
  const mfa = modules.find((entry) => entry.use === MFA_MODULE)
  if (mfa === undefined) return false
  const config = effectiveModuleConfig(mfa)
  if (typeof config === 'object' && config !== null && 'enforce' in config && config.enforce === 'none') return false
  return pipelines.some((def) => def.name === 'login' && pipelineSteps(def.steps).includes('mfa.check'))
}

/**
 * The boot warning for an admin that is open to every address: `admin` is the parsed admin list, `null` when empty.
 * It says so when no second factor is active either, that is, the config has no `mfa-totp` entry, it enforces
 * `none`, or the `login` pipeline has no `mfa.check` step. `undefined` with a list set and under `nuxt dev`,
 * where the lists are not enforced.
 */
export function openAdminWarning(input: {
  admin: BlockList | null
  dev: boolean
  modules: readonly ConfiguredModule[]
  pipelines: readonly Pick<PipelineDefinition, 'name' | 'steps'>[]
}): string | undefined {
  if (input.dev || input.admin !== null) return undefined
  const open =
    'ip allowlist: the admin allowlist is empty, so /admin and the sign-in are open to every address (NUXT_KESTREL_ACCESS_ADMIN)'
  return secondFactorActive(input.modules, input.pipelines)
    ? open
    : `${open}, and no second factor is active, so accounts rely on their password and the rate limits alone`
}
