import { consoleLogger, silentLogger, type Logger } from '@michaelthielemann/kestrel'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { defineModule } from '@michaelthielemann/kestrel'
import { ok } from '@michaelthielemann/kestrel/result'
import { layerBootInput } from './boot-input'

const source = {
  config: { modules: [] },
  modules: {},
  pipelines: [],
  bundledSchemas: { mode: 'none' as const, schemas: {} },
}

describe('layerBootInput warnings', () => {
  const routes = [{ pipeline: 'bulkDeletePage', source: 'deletePage', kind: 'delete', collection: 'pages' }]
  const bulkSource = {
    ...source,
    config: {
      ...source.config,
      modules: [
        { use: '@michaelthielemann/kestrel-bulk-default' as const, defaults: { from: 'preset', values: { routes } } },
      ],
      triggers: [{ http: 'DELETE /pages/:id', pipeline: 'deletePage' }],
    },
    pipelines: [
      {
        name: 'deletePage',
        steps: ['authn.requireUser', 'authn.requireRecentAuth:300', { atomic: ['content.remove:pages'] }],
      },
      {
        name: 'startBulkPageDelete',
        steps: ['authn.requireUser', 'authz.require:pages.delete', 'bulk.start:bulkDeletePage?action=delete'],
      },
    ],
  }

  it('hands on what the host found, and adds an action that cannot run as a job with its cause and its fix', () => {
    const found = { check: 'site-data', message: 'found before' }
    const { warnings } = layerBootInput({ ...bulkSource, warnings: [found] })
    expect(warnings).toEqual([
      found,
      expect.objectContaining({ check: 'preset/bulk-not-derivable', pipeline: 'bulkDeletePage' }),
    ])
    expect(warnings[1]?.message).toContain('authn.requireRecentAuth')
    expect(warnings[1]?.hint).toContain('bulkDeletePage')
  })

  it('does not repeat what the preset said about the same pipeline', () => {
    const said = { check: 'preset/bulk-not-derivable', pipeline: 'bulkDeletePage', message: 'said by the preset' }
    expect(layerBootInput({ ...bulkSource, warnings: [said] }).warnings).toEqual([said])
  })

  it("leaves out an action whose pipeline has a step of the project's own that takes another parameter of the route", () => {
    const shop = defineModule({
      name: 'shop/default',
      provides: [],
      requires: [],
      configSchema: z.object({}),
      setup: () => Promise.resolve({}),
      steps: () => ({ note: () => (ctx) => Promise.resolve(ok(ctx)) }),
      describe: () => ({
        note: (part: string) => ({ summary: `Note the ${part}`, reads: [`params.${part}`], writes: [] }),
      }),
    })
    const [deletePage, start] = bulkSource.pipelines
    const booting = (step: string) =>
      layerBootInput({
        ...bulkSource,
        config: {
          ...bulkSource.config,
          modules: [...bulkSource.config.modules, { use: './modules/shop/module.ts', config: {} }],
        },
        modules: { './modules/shop/module.ts': shop },
        pipelines: [
          { name: 'deletePage', steps: ['authn.requireUser', step, ...(deletePage?.steps.slice(2) ?? [])] },
          ...(start === undefined ? [] : [start]),
        ],
      })
    expect(booting('shop.note:id').warnings).toEqual([])
    const { warnings, pipelines } = booting('shop.note:shelf')
    expect(warnings).toEqual([
      expect.objectContaining({ check: 'preset/bulk-not-derivable', pipeline: 'bulkDeletePage' }),
    ])
    expect(warnings[0]?.message).toContain('route parameter "shelf"')
    expect(pipelines.map((pipeline) => pipeline.name)).toEqual(['deletePage'])
  })

  it('asks nothing of a module that describes its steps only once it is set up', () => {
    const shop = defineModule({
      name: 'shop/default',
      provides: [],
      requires: [],
      configSchema: z.object({}),
      setup: () => Promise.resolve({ reads: ['headers'] }),
      steps: () => ({ note: (ctx) => Promise.resolve(ok(ctx)) }),
      describe: (instance) => ({ note: { summary: 'Note who deletes', reads: instance.reads, writes: [] } }),
    })
    const input = {
      ...bulkSource,
      config: {
        ...bulkSource.config,
        modules: [...bulkSource.config.modules, { use: './modules/shop/module.ts', config: {} }],
      },
      modules: { './modules/shop/module.ts': shop },
    }
    expect(() => layerBootInput(input)).not.toThrow()
  })

  it('has none for a project without one', () => {
    expect(layerBootInput(source).warnings).toEqual([])
  })
})

describe('layerBootInput logger', () => {
  it('writes to the console when the project names no logger', () => {
    expect(layerBootInput(source).logger).toBe(consoleLogger)
  })

  it('hands the logger of the project on to the boot', () => {
    expect(layerBootInput({ ...source, logger: silentLogger }).logger).toBe(silentLogger)
  })

  it('refuses a default export of kestrel.logger.ts that is no Logger, naming the file', () => {
    const notLogger = { info: () => undefined }
    expect(() => layerBootInput({ ...source, logger: boundaryCast<Logger>(notLogger, 'host') })).toThrow(
      /kestrel\.logger\.ts.*step, error/,
    )
    expect(() => layerBootInput({ ...source, logger: boundaryCast<Logger>(42, 'host') })).toThrow(/kestrel\.logger\.ts/)
  })
})
