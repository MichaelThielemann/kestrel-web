import { registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AdminSchema, InsightsManifest } from '#kestrel-admin/types/api'
import { useAuth } from './useAuth'
import { messageOf } from '../utils/display-text'
import { clearInsightsState, useInsights } from './useInsights'
import { useSchema } from './useSchema'

const manifest: InsightsManifest = {
  generatedAt: 0,
  core: { version: '1.0.0' },
  contracts: [],
  modules: [],
  steps: [],
  pipelines: [],
  triggers: { http: [], events: [], crons: [] },
  warnings: [],
}

const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: [],
  capabilities: { insightsManifest: { method: 'GET', path: '/insights' } },
}

describe('insights cache on identity change', () => {
  const unregisterAll: (() => void)[] = []

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useSchema().clear()
  })

  it('clears the cached manifest when the signed-in user resets, so a second user does not see it', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    await useSchema().load()
    unregisterAll.push(registerEndpoint('/api/insights', { method: 'GET', handler: () => manifest }))

    await useInsights().loadManifest()
    expect(useInsights().manifest.value).toEqual(manifest)
    expect(useInsights().availability.value).toBe('ok')

    useAuth().reset()

    expect(useInsights().manifest.value).toBeNull()
    expect(useInsights().availability.value).toBe('unknown')
  })
})

describe('insights answers after an identity change', () => {
  const unregisterAll: (() => void)[] = []

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useSchema().clear()
  })

  it('does not keep a manifest that answers after the signed-in user reset', async () => {
    let asked = false
    let answer: () => void = () => {}
    const held = new Promise<void>((resolve) => {
      answer = resolve
    })
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    await useSchema().load()
    unregisterAll.push(
      registerEndpoint('/api/insights', {
        method: 'GET',
        handler: async () => {
          asked = true
          await held
          return manifest
        },
      }),
    )

    const loading = useInsights().loadManifest()
    await vi.waitFor(() => expect(asked).toBe(true))
    useAuth().reset()
    answer()
    await loading

    expect(useInsights().manifest.value).toBeNull()
    expect(useInsights().availability.value).toBe('unknown')
  })
})

describe('insights stats as a background request', () => {
  const unregisterAll: (() => void)[] = []

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useSchema().clear()
  })

  it('marks loadStats as background only when asked to', async () => {
    const marks: (string | undefined)[] = []
    const withStats: AdminSchema = {
      ...schema,
      capabilities: { ...schema.capabilities, insightsStats: { method: 'GET', path: '/insights/stats' } },
    }
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => withStats }))
    await useSchema().load()
    unregisterAll.push(
      registerEndpoint('/api/insights/stats', {
        method: 'GET',
        handler: (event) => {
          const mark = event.node.req.headers['x-kestrel-background']
          marks.push(Array.isArray(mark) ? mark[0] : mark)
          return { process: {}, pipelines: [] }
        },
      }),
    )

    await useInsights().loadStats()
    await useInsights().loadStats({ background: true })
    expect(marks).toEqual([undefined, '1'])
  })
})

describe('the server load', () => {
  const unregisterAll: (() => void)[] = []

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    clearInsightsState()
    useSchema().clear()
  })

  async function serve(capabilities: AdminSchema['capabilities'], handler: () => unknown): Promise<void> {
    unregisterAll.push(
      registerEndpoint('/api/admin/schema', {
        method: 'GET',
        handler: () => ({ ...schema, capabilities: { ...schema.capabilities, ...capabilities } }),
      }),
    )
    await useSchema().load()
    unregisterAll.push(registerEndpoint('/api/insights/load', { method: 'GET', handler }))
  }

  it('is kept beside the counters', async () => {
    await serve({ insightsLoad: { method: 'GET', path: '/insights/load' } }, () => ({ recent: [] }))
    await useInsights().loadServerLoad()
    expect(useInsights().serverLoad.value).toEqual({ recent: [] })
    expect(useInsights().serverLoadError.value).toBeNull()
  })

  it('is not asked for where the server does not offer it', async () => {
    const asked = vi.fn(() => ({ recent: [] }))
    await serve({}, asked)
    expect(await useInsights().loadServerLoad()).toBeNull()
    expect(asked).not.toHaveBeenCalled()
  })

  it('keeps what was read when a later request fails, and says so', async () => {
    let fail = false
    await serve({ insightsLoad: { method: 'GET', path: '/insights/load' } }, () => {
      if (fail) throw createError({ statusCode: 500, data: { error: { code: 'INTERNAL', message: 'x' } } })
      return { recent: [] }
    })
    await useInsights().loadServerLoad()
    fail = true
    await useInsights().loadServerLoad()
    expect(useInsights().serverLoad.value).toEqual({ recent: [] })
    expect(messageOf(useInsights().serverLoadError.value ?? '')).toContain('The server load could not be loaded.')
  })
})
