import { Socket } from 'node:net'
import { describe, expect, it } from 'vitest'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import {
  accessScope,
  anonymousMediaList,
  isAllowed,
  isInProcess,
  listEntries,
  normalizeAddress,
  openAdminWarning,
  parseAllowlist,
  routedPath,
  truncateAddress,
} from './ip-allowlist'

describe('accessScope', () => {
  it('routes the admin UI, admin API, account routes and every write to the admin scope', () => {
    expect(accessScope('/admin', 'GET')).toBe('admin')
    expect(accessScope('/admin/pages/1?locale=de', 'GET')).toBe('admin')
    expect(accessScope('/api/admin/pages/1', 'GET')).toBe('admin')
    expect(accessScope('/api/login', 'POST')).toBe('admin')
    expect(accessScope('/api/me', 'GET')).toBe('admin')
    expect(accessScope('/api/users', 'GET')).toBe('admin')
    expect(accessScope('/api/pages', 'POST')).toBe('admin')
    expect(accessScope('/api/pages/1', 'DELETE')).toBe('admin')
  })

  it('leaves public pages, assets and anonymous reads in the site scope', () => {
    expect(accessScope('/', 'GET')).toBe('site')
    expect(accessScope('/kontakt', 'GET')).toBe('site')
    expect(accessScope('/_nuxt/a.js', 'GET')).toBe('site')
    expect(accessScope('/api/site/kontakt', 'GET')).toBe('site')
    expect(accessScope('/api/pages?limit=1', 'GET')).toBe('site')
    expect(accessScope('/api/health', 'GET')).toBe('site')
    expect(accessScope('/administrator', 'GET')).toBe('site')
  })
})

describe('accessScope for the media routes', () => {
  it('puts the signed-in folder and trash reads in the admin scope', () => {
    for (const path of [
      '/api/media/folders',
      '/api/media/folders/',
      '/api/media/trash',
      '/api/media/trash?limit=5',
      '/api/media/folders/a/b',
    ]) {
      expect(accessScope(path, 'GET'), path).toBe('admin')
    }
  })

  it('keeps the dead /api/migrations path out of the admin scope and the real one in', () => {
    expect(accessScope('/api/migrations', 'GET')).toBe('site')
    expect(accessScope('/api/admin/migrations', 'GET')).toBe('admin')
  })

  it('puts a media list without ids in the admin scope', () => {
    for (const path of [
      '/api/media',
      '/api/media/',
      '/api/media//',
      '/api/media?folder=a&limit=5',
      '/api/media?ids=',
      '/api/media?ids=,,',
      '/api/media?ids=%20,%20',
      '/api/media?ids=&ids=',
      '/api/media?locale=de',
    ]) {
      expect(accessScope(path, 'GET'), path).toBe('admin')
      expect(accessScope(path, 'HEAD'), path).toBe('admin')
    }
  })

  it('leaves a media list that names ids, and one media item, in the site scope', () => {
    for (const path of [
      '/api/media?ids=a',
      '/api/media/?ids=a,b',
      '/api/media?ids=,a',
      '/api/media?ids=&ids=a',
      '/api/media?folder=x&ids=%20a%20',
      '/api/media/abc',
      '/api/media/abc/file',
      '/api/media/abc?ids=',
    ]) {
      expect(accessScope(path, 'GET'), path).toBe('site')
    }
  })

  it('reads a path with a long run of slashes inside in the time its length takes', () => {
    const path = `/api/media${'/'.repeat(1 << 16)}b`
    const before = process.cpuUsage()
    expect(accessScope(path, 'GET')).toBe('site')
    const { user, system } = process.cpuUsage(before)
    expect((user + system) / 1000).toBeLessThan(500)
  })

  it('takes the query from the third argument when the path carries none', () => {
    expect(accessScope('/api/media', 'GET', { query: 'ids=a' })).toBe('site')
    expect(accessScope('/api/media', 'GET', { query: 'limit=1' })).toBe('admin')
  })

  it('leaves a media list without ids in the site scope when anonymous listing is on', () => {
    expect(accessScope('/api/media', 'GET', { anonymousMediaList: true })).toBe('site')
    expect(accessScope('/api/media?folder=a', 'GET', { anonymousMediaList: true })).toBe('site')
    expect(accessScope('/api/media/folders', 'GET', { anonymousMediaList: true })).toBe('admin')
    expect(accessScope('/api/media', 'POST', { anonymousMediaList: true })).toBe('admin')
  })
})

describe('anonymousMediaList', () => {
  const MEDIA = '@michaelthielemann/kestrel-media-default'

  it('is on only when the media-default entry sets anonymousList to all, written or inherited', () => {
    expect(anonymousMediaList([])).toBe(false)
    expect(anonymousMediaList([{ use: MEDIA }])).toBe(false)
    expect(anonymousMediaList([{ use: MEDIA, config: { anonymousList: 'ids' } }])).toBe(false)
    expect(anonymousMediaList([{ use: MEDIA, config: { anonymousList: 'all' } }])).toBe(true)
    expect(anonymousMediaList([{ use: MEDIA, defaults: { from: 'preset', values: { anonymousList: 'all' } } }])).toBe(
      true,
    )
    expect(
      anonymousMediaList([
        {
          use: MEDIA,
          config: { anonymousList: 'ids' },
          defaults: { from: 'preset', values: { anonymousList: 'all' } },
        },
      ]),
    ).toBe(false)
    expect(
      anonymousMediaList([{ use: '@michaelthielemann/kestrel-content-default', config: { anonymousList: 'all' } }]),
    ).toBe(false)
  })
})

describe('parseAllowlist / isAllowed', () => {
  it('is open when empty', () => {
    expect(parseAllowlist('')).toBeNull()
    expect(parseAllowlist(undefined)).toBeNull()
    expect(isAllowed(null, '203.0.113.9')).toBe(true)
  })

  it('matches IPv4 and IPv6 subnets and single addresses', () => {
    const list = parseAllowlist('203.0.113.0/24, 2001:db8::/32 10.0.0.5')
    expect(isAllowed(list, '203.0.113.200')).toBe(true)
    expect(isAllowed(list, '203.0.114.1')).toBe(false)
    expect(isAllowed(list, '2001:db8:1::42')).toBe(true)
    expect(isAllowed(list, '2001:db9::1')).toBe(false)
    expect(isAllowed(list, '10.0.0.5')).toBe(true)
    expect(isAllowed(list, '10.0.0.6')).toBe(false)
  })

  it('checks IPv4-mapped IPv6 addresses against the IPv4 entries', () => {
    const list = parseAllowlist('10.0.0.0/8')
    expect(normalizeAddress('::ffff:10.1.2.3')).toBe('10.1.2.3')
    expect(isAllowed(list, '::ffff:10.1.2.3')).toBe(true)
    expect(isAllowed(list, '::ffff:11.1.2.3')).toBe(false)
  })

  it('rejects unknown or missing addresses when a list is active', () => {
    const list = parseAllowlist('::1/128')
    expect(isAllowed(list, '::1')).toBe(true)
    expect(isAllowed(list, undefined)).toBe(false)
    expect(isAllowed(list, 'not-an-ip')).toBe(false)
  })

  it('refuses invalid entries with the offending text', () => {
    expect(() => parseAllowlist('10.0.0.0/33')).toThrow(/invalid prefix in "10.0.0.0\/33"/)
    expect(() => parseAllowlist('example.org')).toThrow(/invalid entry "example.org"/)
    expect(() => parseAllowlist('10.0.0.0/8/x')).toThrow(/invalid entry/)
  })
})

describe('routedPath', () => {
  it('resolves literal and encoded dot segments and decodes each segment, as the API router does', () => {
    expect(routedPath('/api/x/../users')).toBe('/api/users')
    expect(routedPath('/api/pages/%2e%2e/users')).toBe('/api/users')
    expect(routedPath('/api/pages/.%2E/me')).toBe('/api/me')
    expect(routedPath('/api/./admin/pages')).toBe('/api/admin/pages')
    expect(routedPath('/api/%61dmin/pages?x=1')).toBe('/api/admin/pages')
    expect(routedPath('//api/users')).toBe('/api/users')
    expect(routedPath('/api/x\\..\\users')).toBe('/api/users')
    expect(routedPath('/kontakt/%zz')).toBe('/kontakt/%zz')
  })

  it('puts every resolved admin path into the admin scope', () => {
    for (const target of [
      '/api/x/../users',
      '/api/pages/%2e%2e/users',
      '/api/./admin/pages',
      '/api/pages/.%2e/me',
      '/x/../admin',
    ]) {
      expect(accessScope(routedPath(target), 'GET'), target).toBe('admin')
    }
  })
})

describe('isInProcess', () => {
  it("recognizes Nitro's in-process request socket, not a network socket", () => {
    expect(
      isInProcess(
        boundaryCast<Parameters<typeof isInProcess>[0]>({ socket: { __unenv__: {}, remoteAddress: '' } }, 'host'),
      ),
    ).toBe(true)
    expect(isInProcess({ socket: new Socket() })).toBe(false)
  })
})

describe('listEntries', () => {
  it('splits on commas and whitespace', () => {
    expect(listEntries(' 10.0.0.1, 10.0.0.0/8  ::1 ')).toEqual(['10.0.0.1', '10.0.0.0/8', '::1'])
    expect(listEntries(undefined)).toEqual([])
  })
})

describe('openAdminWarning', () => {
  const MFA = '@michaelthielemann/kestrel-mfa-totp'
  const listed = parseAllowlist('203.0.113.0/24')
  const withCheck = [{ name: 'login', steps: ['ratelimit.check:login', 'authn.login', 'mfa.check'] }]
  const withoutCheck = [{ name: 'login', steps: ['ratelimit.check:login', 'authn.login'] }]
  const open = (
    modules: { use: string; config?: unknown; defaults?: { from: string; values: Record<string, unknown> } }[],
    pipelines = withCheck,
  ) => openAdminWarning({ admin: null, dev: false, modules, pipelines })

  it('names the setting when the admin list is empty in a production build', () => {
    const warning = open([])
    expect(warning).toContain('NUXT_KESTREL_ACCESS_ADMIN')
    expect(warning).toContain('open')
  })

  it('adds that no second factor is active when the config has no mfa-totp entry', () => {
    expect(open([])).toContain('second factor')
    expect(open([{ use: '@michaelthielemann/kestrel-authn-multi' }])).toContain('second factor')
  })

  it('adds the same when mfa-totp is configured with enforce none, written or inherited from defaults', () => {
    expect(open([{ use: MFA, config: { secretKey: 'k', enforce: 'none' } }])).toContain('second factor')
    const inherited = {
      use: MFA,
      config: { secretKey: 'k' },
      defaults: { from: 'preset', values: { enforce: 'none' } },
    }
    expect(open([inherited])).toContain('second factor')
  })

  it('adds the same when the login pipeline has no mfa.check step, however mfa-totp is configured', () => {
    expect(open([{ use: MFA, config: { secretKey: 'k' } }], withoutCheck)).toContain('second factor')
    expect(open([{ use: MFA, config: { secretKey: 'k' } }], [])).toContain('second factor')
    expect(open([{ use: MFA, config: { secretKey: 'k' } }], [{ name: 'other', steps: ['mfa.check'] }])).toContain(
      'second factor',
    )
  })

  it('leaves the second factor out when mfa-totp enforces it for everyone or for some permissions and login checks it', () => {
    expect(open([{ use: MFA, config: { secretKey: 'k' } }])).not.toContain('second factor')
    expect(open([{ use: MFA, config: { secretKey: 'k', enforce: 'all' } }])).not.toContain('second factor')
    const permissions = [{ use: MFA, config: { secretKey: 'k', enforce: { permissions: ['users.manage'] } } }]
    expect(open(permissions)).not.toContain('second factor')
    expect(open(permissions)).toContain('NUXT_KESTREL_ACCESS_ADMIN')
  })

  it('finds mfa.check inside an atomic group of the login pipeline', () => {
    const grouped = [{ name: 'login', steps: ['authn.login', { atomic: ['mfa.check'] }] }]
    expect(open([{ use: MFA, config: { secretKey: 'k' } }], grouped)).not.toContain('second factor')
  })

  it('is silent with an admin list set and under nuxt dev', () => {
    expect(openAdminWarning({ admin: listed, dev: false, modules: [], pipelines: [] })).toBeUndefined()
    expect(openAdminWarning({ admin: null, dev: true, modules: [], pipelines: [] })).toBeUndefined()
  })
})

describe('truncateAddress', () => {
  it('cuts an IPv4 address to its /24', () => {
    expect(truncateAddress('203.0.113.77')).toBe('203.0.113.0/24')
    expect(truncateAddress('10.0.0.255')).toBe('10.0.0.0/24')
  })

  it('cuts an IPv4-mapped IPv6 address as the IPv4 address, written dotted or in hex', () => {
    expect(truncateAddress('::ffff:203.0.113.77')).toBe('203.0.113.0/24')
    expect(truncateAddress('::FFFF:203.0.113.77')).toBe('203.0.113.0/24')
    expect(truncateAddress('::ffff:cb00:714d')).toBe('203.0.113.0/24')
    expect(truncateAddress('0:0:0:0:0:ffff:203.0.113.77')).toBe('203.0.113.0/24')
    expect(truncateAddress('0:0:0:0:0:FFFF:cb00:714d')).toBe('203.0.113.0/24')
  })

  it('cuts an IPv6 address to its /64, written in full or compressed', () => {
    expect(truncateAddress('2001:db8:1:2:3:4:5:6')).toBe('2001:db8:1:2::/64')
    expect(truncateAddress('2001:0DB8:0001:0002:0003:0004:0005:0006')).toBe('2001:db8:1:2::/64')
    expect(truncateAddress('2001:db8::1')).toBe('2001:db8::/64')
    expect(truncateAddress('2001:db8:0:0:5::1')).toBe('2001:db8::/64')
    expect(truncateAddress('::1')).toBe('::/64')
    expect(truncateAddress('fe80::1%eth0')).toBe('fe80::/64')
    expect(truncateAddress('::ffff:0:1.2.3.4')).toBe('::/64')
    expect(truncateAddress('1:2:3:4:5:6:1.2.3.4')).toBe('1:2:3:4::/64')
    expect(truncateAddress('64:ff9b::203.0.113.77')).toBe('64:ff9b::/64')
  })

  it('returns nothing for a missing or unreadable address', () => {
    expect(truncateAddress(undefined)).toBeUndefined()
    expect(truncateAddress('')).toBeUndefined()
    expect(truncateAddress('not an address')).toBeUndefined()
    expect(truncateAddress('203.0.113.777')).toBeUndefined()
  })
})
