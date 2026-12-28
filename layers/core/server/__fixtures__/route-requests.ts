import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { CREATE, PASSWORD, changeOf, file, mediaSelection, run, type Input, type Instance, type Seed } from './route-permissions'
import { versionIn } from './versioned'

const UUID = '00000000-0000-4000-8000-000000000000'

async function version(instance: Instance, route: string, id?: string, locale = 'de'): Promise<string> {
  const read = await run(instance, route, {
    headers: instance.admin,
    query: { locale },
    ...(id === undefined ? {} : { params: { id } }),
  })
  return versionIn(read)
}

/** A request that would take effect on `route` if the caller were allowed to make it. */
export async function request(
  instance: Instance,
  seed: Seed,
  route: string,
  caller: { username: string },
): Promise<Input> {
  const [method = '', path = ''] = route.split(' ')
  const name = Object.keys(CREATE).find((candidate) => path.split('/').includes(candidate))
  const own = name === undefined ? undefined : seed.collections[name]
  const id = path.startsWith('/users') || path.startsWith('/admin/users')
    ? seed.target
    : path.startsWith('/media/trash')
      ? seed.trashedMedia
      : path.includes('media')
        ? seed.media
        : path.startsWith('/admin/bulk-jobs')
          ? seed.job
          : (own?.id ?? UUID)
  const params: Record<string, string> = {
    id,
    locale: 'en',
    entry: own?.entry ?? UUID,
    revisionId: own?.revision ?? UUID,
    collection: 'team',
    file: 'de.json',
    name: 'dot.png',
    path: path.includes('media') ? 'seeded' : path.startsWith('/admin/redirects') ? 'old' : 'seeded',
  }
  const input: Input = { params }
  if (path.includes('/working-copy')) {
    const live = own?.live ?? UUID
    const expectedUpdatedAt = await version(instance, `GET /admin/${name}/:id/working-copy`, live)
    return {
      params: { id: live },
      query: { locale: 'de', expectedUpdatedAt },
      ...(method === 'PUT' ? { body: changeOf(name ?? 'pages') } : {}),
    }
  }
  const password = PASSWORD
  const selection = async () => ({
    kind: 'entries',
    entries: [
      {
        id: own?.id ?? seed.media,
        updatedAt: Number(await version(instance, `GET /admin/${name ?? 'pages'}/:id`, own?.id)),
      },
    ],
  })

  if (route === 'POST /login' || route === 'POST /login/second-factor')
    return { ...input, body: { username: caller.username, password } }
  if (route === 'POST /me/password')
    return { ...input, body: { currentPassword: password, newPassword: `${password} changed` } }
  if (route === 'POST /me/confirm-password') return { ...input, body: { password } }
  if (route === 'POST /users')
    return { ...input, body: { username: `made-by-${caller.username}`, password: PASSWORD, roles: ['author'] } }
  if (route === 'PATCH /users/:id') return { ...input, body: { roles: ['author'] } }
  if (route === 'PUT /users/:id/password') return { ...input, body: { password: 'another passphrase' } }
  if (path === '/media' && method === 'POST') return { files: [{ ...file, filename: `${caller.username}.png` }] }
  if (path === '/media/:id/file' && method === 'PUT') return { ...input, files: [file] }
  if (path === '/media/:id' && method === 'PATCH')
    return {
      ...input,
      query: { expectedUpdatedAt: await version(instance, 'GET /media/:id', id) },
      body: { alt: 'changed', locale: 'de' },
    }
  if (path === '/media/:id/framing')
    return {
      ...input,
      query: { expectedUpdatedAt: await version(instance, 'GET /media/:id', id) },
      body: { focus: { x: 0, y: 0, w: 0, h: 0 } },
    }
  if (route === 'POST /media/folders') return { body: { path: `made-by-${caller.username}` } }
  if (route === 'PATCH /media/folders/*path') return { ...input, body: { path: 'renamed' } }
  if (route === 'POST /media/trash') return { body: { ids: [seed.media] } }
  if (route === 'POST /media/trash/restore' || route === 'POST /media/trash/purge')
    return { body: { ids: [seed.trashedMedia] } }
  if (route === 'PUT /admin/images/sizes') return { body: { sizes: [{ name: 'card', width: 100, height: 100 }] } }
  if (route === 'POST /admin/media/bulk/move' || route === 'POST /admin/media/bulk/delete')
    return {
      body: {
        requestKey: `${caller.username}-${path}`,
        selection: await mediaSelection(instance, seed.media),
        ...(path.endsWith('move') ? { body: { folder: 'seeded' } } : {}),
      },
    }
  if (path.includes('/bulk/'))
    return { body: { requestKey: `${caller.username}-${path}`, selection: await selection() } }
  if (route === 'PUT /settings') {
    const read = await run(instance, 'GET /admin/settings', { headers: instance.admin, query: { locale: 'de' } })
    const current = boundaryCast<{ mounts?: unknown } | undefined>(read.result, 'host')
    return {
      query: { expectedUpdatedAt: versionIn(read) },
      body: { locale: 'de', title: `By ${caller.username}`, mounts: current?.mounts ?? {} },
    }
  }
  if (route === 'PUT /redirects')
    return {
      query: { expectedUpdatedAt: await version(instance, 'GET /redirects') },
      body: { rules: [{ from: `/from-${caller.username}`, to: '/to', status: '301' }] },
    }
  if (route === 'POST /admin/transfer/uploads') return { body: { size: 4, sha256: '0'.repeat(64) } }
  if (route === 'POST /admin/images/prune') return { body: { sizes: ['card'] } }
  if (route === 'POST /admin/redirects/match') return { body: { paths: ['/seeded'] } }
  if (route === 'POST /admin/inbox/read' || route === 'POST /admin/inbox/remove') return { body: { all: true } }
  if (path.endsWith('/path-preview')) return { body: { locale: 'de', slug: 'previewed' } }
  if (path.endsWith('/current') || path.endsWith('/restore') && path.includes('/revisions/'))
    return { ...input, query: { locale: 'de', expectedUpdatedAt: await version(instance, `GET /admin/${name}/:id`, id) } }
  if (route === 'POST /admin/transfer/exports') return { body: { content: ['team'] } }
  if (route === 'POST /admin/replication/restore') return { body: { at: '2000-01-01T00:00:00.000Z' } }
  if (method === 'POST' && name !== undefined && path === `/${name}`)
    return {
      body: {
        ...CREATE[name],
        ...(name === 'team' || name === 'departments'
          ? { name: caller.username }
          : { slug: `made-${name}-by-${caller.username}` }),
      },
    }
  if (method === 'PATCH' && name !== undefined && path === `/${name}/:id`)
    return {
      params,
      query: { expectedUpdatedAt: await version(instance, `GET /admin/${name}/:id`, id) },
      body: { locale: 'de', ...(name === 'pages' || name === 'blog' ? { title: 'Changed' } : { name: 'Changed' }) },
    }
  if (path.includes('/revisions/') && method === 'PATCH') return { ...input, body: { label: 'named' } }
  if (name !== undefined && (path.includes('/transitions/') || (method === 'DELETE' && path === `/${name}/:id`)))
    return {
      params,
      query: { expectedUpdatedAt: await version(instance, `GET /admin/${name}/:id`, id), locale: 'de' },
      ...(path.endsWith('/schedule') && method === 'PUT' ? { body: { at: Date.UTC(2999, 0, 1) } } : {}),
    }
  if (path.includes('/trash/purge')) return { body: { ids: [own?.entry ?? UUID] } }
  return { ...input, query: { locale: 'de' } }
}
