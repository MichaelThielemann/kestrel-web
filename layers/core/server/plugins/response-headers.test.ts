import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

interface FakeEvent {
  headers: Map<string, string>
}

interface FakeResponse {
  headers?: Record<string, string>
}

interface Hooks {
  request?: (event: FakeEvent) => void
  'render:response'?: (response: FakeResponse) => void
  beforeResponse?: (event: FakeEvent) => void
}

type Plugin = (nitro: {
  hooks: { hook: <K extends keyof Hooks>(name: K, handler: NonNullable<Hooks[K]>) => void }
}) => void

function isPlugin(value: unknown): value is Plugin {
  return typeof value === 'function'
}

async function start(): Promise<Hooks> {
  const module = await import('./response-headers')
  if (!isPlugin(module.default)) throw new Error('the plugin does not export a function')
  const hooks: Hooks = {}
  module.default({
    hooks: {
      hook: (name, handler) => {
        Object.assign(hooks, { [name]: handler })
      },
    },
  })
  return hooks
}

describe('response-headers plugin', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.stubGlobal('defineNitroPlugin', (plugin: Plugin) => plugin)
    vi.stubGlobal('setResponseHeader', (event: FakeEvent, name: string, value: string) =>
      event.headers.set(name, value),
    )
    vi.stubGlobal('removeResponseHeader', (event: FakeEvent, name: string) => event.headers.delete(name))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('marks every request nosniff', async () => {
    const hooks = await start()
    const event: FakeEvent = { headers: new Map() }
    hooks.request?.(event)
    expect(event.headers.get('x-content-type-options')).toBe('nosniff')
  })

  it('drops x-powered-by from a rendered response and from the final response', async () => {
    const hooks = await start()
    const response: FakeResponse = { headers: { 'content-type': 'text/html', 'x-powered-by': 'Nuxt' } }
    hooks['render:response']?.(response)
    expect(response.headers).toEqual({ 'content-type': 'text/html' })

    const event: FakeEvent = { headers: new Map([['x-powered-by', 'Nuxt']]) }
    hooks.beforeResponse?.(event)
    expect(event.headers.has('x-powered-by')).toBe(false)
  })
})
