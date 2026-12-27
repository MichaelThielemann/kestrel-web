import { pipelineSteps } from '@michaelthielemann/kestrel/definePipeline'
import { describe, expect, it } from 'vitest'
import { accessScope } from '../server/utils/ip-allowlist'
import { checkPreset, featureOrder } from './index'
import { syntheticContentTypes } from './__fixtures__/synthetic-collections'

const BASE_MODULES = [
  { use: '@michaelthielemann/kestrel-authn-multi' },
  { use: '@michaelthielemann/kestrel-authz-roles' },
  { use: '@michaelthielemann/kestrel-content-default', config: { trashRetentionDays: 30 } },
  {
    use: '@michaelthielemann/kestrel-validate-jsonschema',
    config: { schemas: { 'pages.body': 'x', 'redirects.rules': 'y' } },
  },
  { use: '@michaelthielemann/kestrel-media-default', config: { trashRetentionDays: 30 } },
  { use: '@michaelthielemann/kestrel-events-inmemory' },
  { use: '@michaelthielemann/kestrel-events-direct' },
]

function composed() {
  const first = checkPreset({ modules: BASE_MODULES, features: [...featureOrder], collections: syntheticContentTypes })
  const needed = first.problems.flatMap((problem) => /requires module "([^"]+)"/.exec(problem.message)?.[1] ?? [])
  const modules = [...BASE_MODULES, ...[...new Set(needed)].map((use) => ({ use }))]
  return checkPreset({ modules, features: [...featureOrder], collections: syntheticContentTypes }).preset
}

interface Route {
  method: string
  path: string
  pipeline: string
  steps: string[]
}

function routesOf(preset: ReturnType<typeof composed>): Route[] {
  const steps = new Map(preset.pipelines.map((pipeline) => [pipeline.name, pipelineSteps(pipeline.steps)]))
  return preset.triggers.flatMap((trigger) => {
    if (!('http' in trigger)) return []
    const [method = '', route = ''] = trigger.http.split(' ')
    const path = `/api${route.replace(/:[A-Za-z_]+/g, 'id').replace(/\*[A-Za-z_]+/g, 'a/b')}`
    return [{ method, path, pipeline: trigger.pipeline, steps: steps.get(trigger.pipeline) ?? [] }]
  })
}

describe('the admin scope of the IP allowlist', () => {
  const routes = routesOf(composed())
  const signedIn = routes.filter((route) => route.steps.includes('authn.requireUser'))

  it('covers the preset with every feature on and the synthetic collections', () => {
    expect(routes.length).toBeGreaterThan(100)
    expect(signedIn.length).toBeGreaterThan(80)
    expect(signedIn.map((route) => `${route.method} ${route.path}`)).toEqual(
      expect.arrayContaining([
        'GET /api/media/folders',
        'GET /api/media/trash',
        'GET /api/me',
        'GET /api/users',
        'GET /api/admin/migrations',
      ]),
    )
  })

  it('puts every route that needs a signed-in user in the admin scope', () => {
    const outside = signedIn
      .filter((route) => accessScope(route.path, route.method) !== 'admin')
      .map((route) => `${route.method} ${route.path} (${route.pipeline})`)
    expect(outside).toEqual([])
  })

  it('keeps the anonymous reads in the site scope', () => {
    const anonymous = routes.filter(
      (route) =>
        route.method === 'GET' && !route.steps.includes('authn.requireUser') && !route.path.startsWith('/api/admin/'),
    )
    expect(anonymous.length).toBeGreaterThan(10)
    const named = new Set(['listMedia'])
    const inAdmin = anonymous
      .filter((route) => !named.has(route.pipeline) && accessScope(route.path, route.method) === 'admin')
      .map((route) => `${route.method} ${route.path} (${route.pipeline})`)
    expect(inAdmin).toEqual([])
  })

  it('decides the media list by its query, the one read that signs in only without ids', () => {
    const list = routes.find((route) => route.pipeline === 'listMedia')
    expect(list?.steps).toContain('authn.identifyUser')
    expect(list?.steps).not.toContain('authn.requireUser')
    expect(accessScope('/api/media', 'GET')).toBe('admin')
    expect(accessScope('/api/media?ids=a', 'GET')).toBe('site')
  })
})
