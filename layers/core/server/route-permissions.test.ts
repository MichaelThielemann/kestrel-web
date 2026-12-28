import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { featureOrder } from '#kestrel/pipelines'
import {
  PASSWORD,
  bootInstance,
  playgroundRoles,
  run,
  seed,
  settled,
  stored,
  type Instance,
  type RoleConfig,
  type Seed,
} from './__fixtures__/route-permissions'
import { request } from './__fixtures__/route-requests'

type Requirement = string

const collection = (name: string, readable: string): Record<string, Requirement> => ({
  [`GET /${name}`]: readable,
  [`GET /${name}/:id`]: readable,
  [`GET /admin/${name}`]: `${name}.manage`,
  [`GET /admin/${name}/:id`]: `${name}.manage`,
  [`POST /${name}`]: `${name}.write`,
  [`PATCH /${name}/:id`]: `${name}.write`,
  [`DELETE /${name}/:id`]: `${name}.delete`,
  [`DELETE /${name}/:id/translations/:locale`]: `${name}.delete`,
  [`GET /admin/translations/of/${name}`]: `${name}.manage`,
  [`GET /admin/translations/of/${name}/:id`]: `${name}.manage`,
  [`POST /admin/translations/of/${name}/:id/:locale/current`]: `${name}.write`,
  [`GET /admin/references/to/${name}`]: `${name}.manage`,
  [`GET /admin/references/to/${name}/:id`]: `${name}.manage`,
  [`GET /admin/delivery-status/${name}`]: `${name}.manage`,
  [`GET /admin/${name}/:id/revisions`]: `${name}.manage`,
  [`GET /admin/${name}/:id/revisions/:revisionId`]: `${name}.manage`,
  [`PATCH /admin/${name}/:id/revisions/:revisionId`]: `${name}.write`,
  [`POST /admin/${name}/:id/revisions/:revisionId/restore`]: `${name}.write`,
  [`GET /admin/${name}/trash`]: `${name}.write`,
  [`POST /admin/${name}/trash/:entry/restore`]: `${name}.write`,
  [`POST /admin/${name}/trash/:entry/restore-translation`]: `${name}.write`,
  [`POST /admin/${name}/trash/purge`]: `${name}.delete`,
  [`POST /admin/${name}/trash/empty`]: `${name}.delete`,
  [`POST /${name}/:id/presence`]: `${name}.write`,
  [`DELETE /${name}/:id/presence`]: `${name}.write`,
  [`POST /admin/${name}/bulk/delete`]: `${name}.delete`,
  [`POST /admin/${name}/bulk/restore`]: `${name}.write`,
  [`GET /admin/${name}/presence`]: `${name}.write`,
})

const schedules = (route: string, permission: Requirement): [string, Requirement][] => [
  [`PUT ${route}/schedule`, permission],
  [`DELETE ${route}/schedule`, permission],
]

const workflow = (name: string): Record<string, Requirement> => ({
  [`GET /admin/${name}/:id/workflow`]: `${name}.manage`,
  [`GET /admin/${name}/:id/workflow/history`]: `${name}.manage`,
  ...Object.fromEntries(
    (['publish', 'unpublish', 'finish', 'reopen'] as const).flatMap((transition): [string, Requirement][] => {
      const scheduled = transition === 'publish' || transition === 'unpublish'
      const permission = `${name}.${scheduled ? 'publish' : 'write'}`
      const route = `/admin/${name}/:id/transitions/${transition}`
      return [
        [`POST ${route}`, permission],
        [`POST /admin/${name}/bulk/transition-${transition}`, permission],
        ...(scheduled ? schedules(route, permission) : []),
      ]
    }),
  ),
})

const workingCopies = (name: string): Record<string, Requirement> => ({
  [`GET /admin/${name}/working-copies`]: `${name}.manage`,
  [`GET /admin/${name}/:id/working-copy`]: `${name}.write`,
  [`PUT /admin/${name}/:id/working-copy`]: `${name}.write`,
  [`DELETE /admin/${name}/:id/working-copy`]: `${name}.write`,
  [`POST /admin/${name}/:id/working-copy/apply`]: `${name}.publish`,
})

const all = (permission: Requirement, routes: string[]): Record<string, Requirement> =>
  Object.fromEntries(routes.map((route) => [route, permission]))

const TABLE: Record<string, Requirement> = {
  ...all('public', [
    'POST /login',
    'POST /login/second-factor',
    'GET /redirects.json',
    'GET /sitemap.xml',
    'GET /robots.txt',
    'GET /llms.txt',
    'GET /llms-full.txt',
    'GET /_search/:file',
    'GET /_data/:collection/:file',
  ]),
  ...all('signed-in', ['POST /logout', 'GET /me']),
  ...all('role', [
    'POST /me/password',
    'POST /me/confirm-password',
    'GET /me/sessions',
    'DELETE /me/sessions/:id',
    'POST /me/sessions/end-others',
    'GET /me/session',
    'GET /admin/inbox',
    'GET /admin/inbox/unread',
    'POST /admin/inbox/read',
    'POST /admin/inbox/remove',
    'GET /admin/bulk-jobs',
    'GET /admin/bulk-jobs/:id',
    'POST /admin/bulk-jobs/:id/cancel',
    'POST /admin/bulk-jobs/:id/retry',
    'POST /admin/bulk-jobs/:id/remove',
  ]),
  ...all('users.manage', [
    'GET /users',
    'GET /users/roles',
    'POST /users',
    'GET /users/:id',
    'PATCH /users/:id',
    'PUT /users/:id/password',
    'DELETE /users/:id',
    'POST /users/:id/deactivate',
    'POST /users/:id/activate',
    'GET /users/second-factor',
    'GET /users/second-factor/states',
    'DELETE /users/:id/second-factor',
    'POST /admin/users/:id/audit/anonymize',
    'POST /admin/users/:id/revisions/reassign',
    'POST /admin/users/:id/workflow/reassign',
  ]),
  ...all('system.manage', [
    'GET /admin/events/delivery',
    'GET /admin/events/status',
    'GET /admin/events/dead',
    'GET /admin/events/running',
    'POST /admin/events/retry',
    'POST /admin/events/dead/:id/retry',
    'POST /admin/events/:id/abandon',
    'GET /admin/replication/status',
    'GET /admin/replication/points',
    'POST /admin/replication/snapshot',
    'POST /admin/replication/restore',
    'POST /admin/paths/rebuild',
  ]),
  ...all('migrations.manage', ['GET /admin/migrations', 'POST /admin/migrations/apply']),
  ...all('insights.read', ['GET /admin/insights/manifest', 'GET /admin/insights/stats', 'GET /admin/insights/load']),
  ...all('transfer.import', [
    'POST /admin/transfer/uploads',
    'POST /admin/transfer/uploads/:id/parts',
    'POST /admin/transfer/jobs/:id/stage',
    'GET /admin/transfer/jobs/running',
    'GET /admin/transfer/jobs/:id',
    'POST /admin/transfer/jobs/:id/check',
    'POST /admin/transfer/jobs/:id/confirm',
    'POST /admin/transfer/jobs/:id/cancel',
    'POST /admin/transfer/jobs/:id/retry',
    'GET /admin/transfer/jobs/:id/report',
  ]),
  ...all('transfer.export', [
    'POST /admin/transfer/exports',
    'POST /admin/transfer/exports/describe',
    'GET /admin/transfer/exports/running',
    'GET /admin/transfer/exports/:id',
    'GET /admin/transfer/exports/:id/parts',
    'POST /admin/transfer/exports/:id/cancel',
    'GET /admin/transfer/exports/:id/report',
  ]),

  'GET /settings': 'settings.read',
  'GET /admin/settings': 'settings.write',
  'PUT /settings': 'settings.write',
  'POST /settings/presence': 'settings.write',
  'DELETE /settings/presence': 'settings.write',
  'GET /admin/settings/presence': 'settings.write',
  'GET /admin/redirects/presence': 'redirects.write',
  'GET /admin/delivery-status/settings': 'settings.manage',
  'GET /redirects': 'redirects.read',
  'PUT /redirects': 'redirects.write',
  'POST /redirects/presence': 'redirects.write',
  'DELETE /redirects/presence': 'redirects.write',
  'GET /admin/delivery-status/redirects': 'redirects.manage',
  'POST /admin/redirects/match': 'redirects.read',
  'GET /admin/redirects/auto': 'redirects.read',
  'DELETE /admin/redirects/auto/*path': 'redirects.write',

  ...collection('pages', 'pages.read'),
  ...collection('blog', 'blog.read'),
  ...collection('team', 'team.read'),
  ...collection('departments', 'departments.read'),
  ...workflow('pages'),
  ...workflow('blog'),
  ...workflow('team'),
  ...workingCopies('pages'),
  ...workingCopies('blog'),
  ...workingCopies('team'),
  'GET /site/*path': 'pages.read',
  'GET /routes/blog/*path': 'blog.read',
  'GET /admin/pages/tree': 'pages.manage',
  'POST /admin/pages/path-preview': 'pages.write',
  'POST /admin/blog/path-preview': 'blog.write',
  'GET /admin/references/broken': 'pages.manage',
  'GET /admin/links/broken': 'pages.manage',
  'POST /admin/references/rebuild': 'system.manage',
  'POST /admin/links/rebuild': 'system.manage',
  'GET /admin/publish-status/pages': 'pages.manage',
  'GET /admin/publish-status/pages/:id': 'pages.manage',
  'GET /admin/publish-status/blog/:id': 'blog.manage',
  'POST /admin/publish-all/pages': 'pages.manage',
  'POST /admin/publish-all/blog': 'blog.manage',
  'POST /admin/publish-stale/pages/retry': 'pages.manage',
  'POST /admin/rerender/pages/:id': 'pages.write+pages.manage',
  'POST /admin/rerender/blog/:id': 'blog.write+blog.manage',

  ...all('media.read', [
    'GET /media/:id',
    'GET /media/:id/file',
    'GET /media/:id/variants/:file',
    'GET /media/:id/:name',
  ]),
  ...all('media.list', [
    'GET /media',
    'GET /media/folders',
    'GET /admin/references/to/media',
    'GET /admin/references/to/media/:id',
  ]),
  ...all('media.write', [
    'POST /media',
    'PATCH /media/:id',
    'PUT /media/:id/file',
    'PUT /media/:id/framing',
    'POST /media/folders',
    'PATCH /media/folders/*path',
    'GET /media/trash',
    'POST /media/trash/restore',
    'POST /admin/media/bulk/move',
  ]),
  ...all('media.delete', [
    'DELETE /media/:id',
    'DELETE /media/folders/*path',
    'POST /media/trash',
    'POST /media/trash/folders/*path',
    'POST /media/trash/purge',
    'DELETE /media/trash/:id',
    'POST /media/trash/empty',
    'POST /admin/media/bulk/delete',
  ]),
  ...all('media.manage', [
    'POST /admin/media/export',
    'POST /admin/media/reconcile',
    'POST /admin/media/reconcile/delete',
    'POST /admin/media/strip-stored',
    'POST /admin/media/repair-public',
  ]),
  'GET /admin/images/sizes': 'images.read',
  'GET /admin/images/status': 'images.read',
  'PUT /admin/images/sizes': 'images.write',
  'POST /admin/images/sync': 'images.manage',
  'POST /admin/images/prune': 'images.manage',
  'POST /admin/images/retry-failed': 'images.manage',
}

const LAST = ['POST /me/password', 'POST /logout']

const CALLERS = ['anonymous', 'roleless', 'viewer', 'manager', 'author', 'editor', 'admin'] as const
type Caller = (typeof CALLERS)[number]

const grants = (granted: readonly string[], permission: string) =>
  granted.some(
    (one) => one === '*' || one === permission || (one.endsWith('.*') && permission.startsWith(one.slice(0, -1))),
  )

function expected(config: RoleConfig, caller: Caller, requirement: Requirement): 'allowed' | 401 | 403 {
  if (requirement === 'public') return 'allowed'
  const anonymous = caller === 'anonymous'
  if (requirement === 'signed-in') return anonymous ? 401 : 'allowed'
  if (requirement === 'role') return anonymous ? 401 : caller === 'roleless' ? 403 : 'allowed'
  const granted = [...config.anonymous, ...(config.roles[caller] ?? [])]
  if (requirement.split('+').every((permission) => grants(granted, permission))) return 'allowed'
  return anonymous ? 401 : 403
}

describe('every route answers every role as the role configuration says', () => {
  let config: RoleConfig
  const instances = new Map<Caller, { instance: Instance; seeded: Seed }>()

  beforeAll(async () => {
    config = await playgroundRoles()
    for (const caller of CALLERS) {
      const instance = await bootInstance(config)
      instances.set(caller, { instance, seeded: await seed(instance) })
    }
  }, 120_000)

  afterAll(async () => {
    await Promise.all([...instances.values()].map(({ instance }) => instance.stop()))
  })

  const routesOf = (instance: Instance) =>
    instance.preset.kestrel.triggers.http.map((trigger) => `${trigger.method} /${trigger.segments.join('/')}`)

  it('boots every feature of the preset', () => {
    const [first] = instances.values()
    expect(
      first!.instance.preset.features.toSorted(),
      'add each missing feature, with the options that add its routes, to bootInstance and its routes to TABLE',
    ).toEqual(featureOrder.toSorted())
  })

  it('has a row for every route and every configured role', () => {
    const [first] = instances.values()
    const routes = routesOf(first!.instance)
    expect(
      routes.filter((route) => TABLE[route] === undefined),
      'add each of these routes to TABLE with what it asks of its caller',
    ).toEqual([])
    expect(
      Object.keys(TABLE).filter((route) => !routes.includes(route)),
      'remove these rows from TABLE, no route answers them',
    ).toEqual([])
    expect(CALLERS.slice(2).toSorted()).toEqual(Object.keys(config.roles).toSorted())
  })

  it.concurrent.each(CALLERS)(
    'answers %s',
    async (caller) => {
      const { instance, seeded } = instances.get(caller)!
      const username = caller === 'anonymous' ? 'viewer' : caller === 'admin' ? 'chief' : caller
      const roles = caller === 'anonymous' ? ['viewer'] : caller === 'roleless' ? [] : [caller]
      const created = await run(instance, 'POST /users', {
        headers: instance.admin,
        body: { username, password: PASSWORD, roles },
      })
      expect(created.status).toBe(200)
      const headers = caller === 'anonymous' ? {} : await instance.preset.login(username, PASSWORD)
      await settled(instance)

      const rows = routesOf(instance)
        .filter((route) => TABLE[route] !== undefined)
        .map((route) => ({ route, want: expected(config, caller, TABLE[route]!) }))
      const refused = rows.filter((row) => row.want !== 'allowed')
      const allowed = rows
        .filter((row) => row.want === 'allowed')
        .toSorted((a, b) => LAST.indexOf(a.route) - LAST.indexOf(b.route))
      const wrong: string[] = []
      let before = stored(instance)
      for (const { route, want } of [...refused, ...allowed]) {
        const input = await request(instance, seeded, route, { username })
        const answer = await run(instance, route, { ...input, headers })
        const fits =
          want === 'allowed'
            ? answer.status !== 401 && answer.status !== 403 && answer.status < 500
            : answer.status === want
        if (!fits) wrong.push(`${route}: expected ${want}, got ${answer.status} ${answer.error ?? ''}`)
        if (want === 'allowed' || route.startsWith('GET ')) continue
        const after = stored(instance)
        const changed = Object.keys(after).filter((table) => after[table] !== before[table])
        if (changed.length > 0) wrong.push(`${route}: refused, but changed ${changed.join(', ')}`)
        before = after
      }
      expect(wrong, caller).toEqual([])
    },
    60_000,
  )
})
