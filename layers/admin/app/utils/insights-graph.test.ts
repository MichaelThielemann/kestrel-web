import { describe, expect, it } from 'vitest'
import type { InsightsManifest, InsightsPipelineStep } from '#kestrel-admin/types/api'
import { boundaryCast } from '#kestrel/cast'
import manifest from './__fixtures__/insights-manifest.json'
import { buildGraph, moduleLevels, moduleRelations, stepSegments } from './insights-graph'

const typedManifest = boundaryCast<InsightsManifest>(manifest, 'json')

describe('buildGraph', () => {
  it('creates one node per module plus one per present trigger kind', () => {
    const { nodes } = buildGraph(typedManifest)
    const moduleNodes = nodes.filter((n) => n.kind === 'module')
    const triggerNodes = nodes.filter((n) => n.kind === 'trigger')
    expect(moduleNodes).toHaveLength(typedManifest.modules.length)
    expect(triggerNodes).toHaveLength(3)
  })

  it('creates a contract edge from provider to consumer', () => {
    const { edges } = buildGraph(typedManifest)
    const edge = edges.find(
      (e) => e.kind === 'contract' && e.source === 'persistence/sqlite' && e.target === 'authn/multi',
    )
    expect(edge).toBeDefined()
    expect(edge?.label).toBe('persistence@2')
    expect(edge?.sourceHandle).toBe('contracts-out')
    expect(edge?.targetHandle).toBe('contracts-in')
  })

  it('creates an optional contract edge', () => {
    const { edges } = buildGraph(typedManifest)
    const edge = edges.find(
      (e) => e.kind === 'contract-optional' && e.source === 'events/inmemory' && e.target === 'authn/multi',
    )
    expect(edge).toBeDefined()
    expect(edge?.label).toBe('events@1')
  })

  it('creates pipeline edges following the login pipeline step order', () => {
    const { edges } = buildGraph(typedManifest)
    const first = edges.find(
      (e) => e.kind === 'pipeline' && e.source === 'ratelimit/memory' && e.target === 'authn/multi',
    )
    const second = edges.find(
      (e) => e.kind === 'pipeline' && e.source === 'authn/multi' && e.target === 'events/inmemory',
    )
    expect(first).toBeDefined()
    expect(second).toBeDefined()
    expect(first?.pipelines).toContain('login')
  })

  it('has no self edges', () => {
    const { edges } = buildGraph(typedManifest)
    expect(edges.every((e) => e.source !== e.target)).toBe(true)
  })

  it('dedupes pipeline edges between the same module pair and collects pipeline names', () => {
    const { edges } = buildGraph(typedManifest)
    const authRequire = edges.filter(
      (e) => e.kind === 'pipeline' && e.source === 'authn/multi' && e.target === 'authz/roles',
    )
    expect(authRequire).toHaveLength(1)
    expect(authRequire[0]?.pipelines).toEqual(['listPages', 'insightsManifest'])
  })

  it('points trigger edges to the module owning the first pipeline step', () => {
    const { edges } = buildGraph(typedManifest)
    const httpEdge = edges.find((e) => e.kind === 'trigger' && e.source === 'trigger:http')
    expect(httpEdge).toBeDefined()
    expect(httpEdge?.target).toBe('ratelimit/memory')
  })

  it('removes an edge family when its option is off but keeps nodes', () => {
    const { nodes, edges } = buildGraph(typedManifest, { contracts: false })
    expect(edges.some((e) => e.kind === 'contract' || e.kind === 'contract-optional')).toBe(false)
    expect(nodes.filter((n) => n.kind === 'module')).toHaveLength(typedManifest.modules.length)
  })

  it('omits trigger nodes when triggers are off', () => {
    const { nodes, edges } = buildGraph(typedManifest, { triggers: false })
    expect(nodes.some((n) => n.kind === 'trigger')).toBe(false)
    expect(edges.some((e) => e.kind === 'trigger')).toBe(false)
  })

  it('yields no trigger node for a trigger kind with no entries', () => {
    const noCrons: InsightsManifest = { ...typedManifest, triggers: { ...typedManifest.triggers, crons: [] } }
    const { nodes, edges } = buildGraph(noCrons)
    expect(nodes.some((n) => n.id === 'trigger:cron')).toBe(false)
    expect(edges.some((e) => e.source === 'trigger:cron')).toBe(false)
  })
})

describe('moduleLevels', () => {
  it('puts a module that requires nothing at level 1 and a module on top of its deepest provider', () => {
    const levels = moduleLevels(typedManifest)
    expect(levels.get('persistence/sqlite')).toBe(1)
    expect(levels.get('events/inmemory')).toBe(1)
    expect(levels.get('authn/multi')).toBe(2)
    expect(levels.get('content/default')).toBe(2)
  })

  it('ignores optional contracts', () => {
    const levels = moduleLevels(typedManifest)
    expect(levels.get('authz/roles')).toBe(1)
    expect(levels.get('content/default')).toBe(2)
  })

  it('counts a chain of requirements level by level', () => {
    const chain: InsightsManifest = {
      ...typedManifest,
      modules: typedManifest.modules.map((m) =>
        m.name === 'persistence/sqlite' ? { ...m, requires: ['blobstore@1'] } : m,
      ),
    }
    const levels = moduleLevels(chain)
    expect(levels.get('blobstore/filesystem')).toBe(1)
    expect(levels.get('persistence/sqlite')).toBe(2)
    expect(levels.get('authn/multi')).toBe(3)
  })

  it('terminates on a cycle and gives every module a level', () => {
    const cyclic: InsightsManifest = {
      ...typedManifest,
      modules: typedManifest.modules.map((m) =>
        m.name === 'persistence/sqlite' ? { ...m, requires: ['authn@1'] } : m,
      ),
    }
    const levels = moduleLevels(cyclic)
    expect(levels.size).toBe(typedManifest.modules.length)
    expect([...levels.values()].every((level) => level >= 1)).toBe(true)
  })
})

describe('event edges', () => {
  it('draws the edge from the module a sending pipeline starts with, as the trigger edges do, to the module whose pipeline the event starts', () => {
    const { edges } = buildGraph(typedManifest)
    const event = edges.filter((e) => e.kind === 'event')
    expect(event).toHaveLength(1)
    expect(event[0]).toMatchObject({ source: 'ratelimit/memory', target: 'persistence/sqlite', label: 'auth.loggedIn' })
  })

  it('also takes an event a module lists in emits, which no pipeline step sends', () => {
    const outside: InsightsManifest = {
      ...typedManifest,
      modules: typedManifest.modules.map((m) => (m.name === 'authz/roles' ? { ...m, emits: ['x.y'] } : m)),
      triggers: {
        ...typedManifest.triggers,
        events: [...typedManifest.triggers.events, { event: 'x.y', pipeline: 'auditAuth' }],
      },
    }
    const own = buildGraph(outside).edges.filter((e) => e.kind === 'event' && e.label === 'x.y')
    expect(own).toHaveLength(1)
    expect(own[0]).toMatchObject({ source: 'authz/roles', target: 'persistence/sqlite' })
  })

  it('leaves them out when events are off', () => {
    const { edges } = buildGraph(typedManifest, { events: false })
    expect(edges.some((e) => e.kind === 'event')).toBe(false)
  })

  it('shows the first event and the number of the others on a pair that exchanges several', () => {
    const many: InsightsManifest = {
      ...typedManifest,
      modules: typedManifest.modules.map((m) =>
        m.name === 'ratelimit/memory' ? { ...m, emits: ['auth.loggedOut'] } : m,
      ),
      triggers: {
        ...typedManifest.triggers,
        events: [...typedManifest.triggers.events, { event: 'auth.loggedOut', pipeline: 'auditAuth' }],
      },
    }
    expect(buildGraph(many).edges.find((e) => e.kind === 'event')?.label).toBe('auth.loggedIn +1')
  })
})

describe('moduleRelations', () => {
  it('names the modules a module uses and the modules that use it', () => {
    const relations = moduleRelations(typedManifest, 'persistence/sqlite')
    expect(relations.uses).toEqual([])
    expect(relations.usedBy).toEqual(['authn/multi', 'content/default'])
    expect(moduleRelations(typedManifest, 'authn/multi').uses).toEqual(['persistence/sqlite'])
  })

  it('lists the events a module sends and the events that start a pipeline it begins', () => {
    expect(moduleRelations(typedManifest, 'ratelimit/memory').sends).toEqual([
      { event: 'auth.loggedIn', pipeline: 'login' },
    ])
    expect(moduleRelations(typedManifest, 'persistence/sqlite').receives).toEqual([
      { event: 'auth.loggedIn', pipeline: 'auditAuth' },
    ])
    expect(moduleRelations(typedManifest, 'authz/roles')).toEqual({ uses: [], usedBy: [], sends: [], receives: [] })
  })

  it('lists an event a module both sends and receives, although no edge joins a module to itself', () => {
    const same: InsightsManifest = {
      ...typedManifest,
      pipelines: typedManifest.pipelines.map((p) =>
        p.name === 'auditAuth' ? { ...p, steps: p.steps.map((step) => ({ ...step, module: 'ratelimit/memory' })) } : p,
      ),
    }
    const relations = moduleRelations(same, 'ratelimit/memory')
    expect(relations.sends).toEqual([{ event: 'auth.loggedIn', pipeline: 'login' }])
    expect(relations.receives).toEqual([{ event: 'auth.loggedIn', pipeline: 'auditAuth' }])
    expect(buildGraph(same).edges.some((e) => e.kind === 'event')).toBe(false)
  })

  it('is empty for an unknown module', () => {
    expect(moduleRelations(typedManifest, 'nope')).toEqual({ uses: [], usedBy: [], sends: [], receives: [] })
  })
})

function step(spec: string, atomic?: number): InsightsPipelineStep {
  return {
    spec,
    name: spec,
    module: 'm',
    description: { summary: '', reads: [], writes: [] },
    ...(atomic === undefined ? {} : { atomic }),
  }
}

describe('stepSegments', () => {
  it('keeps a step with no atomic ordinal as its own segment', () => {
    expect(stepSegments([step('a')])).toEqual([{ kind: 'step', step: step('a') }])
  })

  it('groups consecutive steps sharing the same ordinal into one segment', () => {
    const segments = stepSegments([step('a'), step('b', 1), step('c', 1), step('d')])
    expect(segments).toEqual([
      { kind: 'step', step: step('a') },
      { kind: 'group', steps: [step('b', 1), step('c', 1)] },
      { kind: 'step', step: step('d') },
    ])
  })

  it('starts a new group when the ordinal changes', () => {
    const segments = stepSegments([step('a', 1), step('b', 2)])
    expect(segments).toEqual([
      { kind: 'group', steps: [step('a', 1)] },
      { kind: 'group', steps: [step('b', 2)] },
    ])
  })
})
