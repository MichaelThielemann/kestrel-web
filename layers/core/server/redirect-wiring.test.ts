import { rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { silentLogger, type Logger } from '@michaelthielemann/kestrel'
import type { PipelineDefinition } from '@michaelthielemann/kestrel/definePipeline'
import { bootPlaygroundPreset, type BootedPreset, type BootOptions } from './__fixtures__/boot-preset'
import { movedPagesKeepAddress } from './utils/admin-schema'
import { tempDir } from '../../../test-setup/temp-dir.ts'

const ASKING = 'delivery.deliveredPaths'

describe('pipelines of a project that list the redirects without asking what is delivered', () => {
  let appRoot: string
  let preset: BootedPreset | undefined

  beforeEach(() => {
    appRoot = tempDir('kestrel-web-redirect-wiring-')
    process.env.KESTREL_APP_ROOT = appRoot
    process.env.KESTREL_BLOCK_SCHEMA = fileURLToPath(
      new URL('../pipelines/__fixtures__/pages.body.json', import.meta.url),
    )
  })

  afterEach(async () => {
    await preset?.kestrel.stop()
    preset = undefined
    delete process.env.KESTREL_APP_ROOT
    delete process.env.KESTREL_BLOCK_SCHEMA
    rmSync(appRoot, { recursive: true, force: true })
  })

  const without = (chosen: (name: string) => boolean) => (pipelines: PipelineDefinition[]) =>
    pipelines.map((pipeline) =>
      chosen(pipeline.name) ? { ...pipeline, steps: pipeline.steps.filter((step) => step !== ASKING) } : pipeline,
    )

  async function start(options: BootOptions): Promise<string[]> {
    const warnings: string[] = []
    const logger: Logger = { ...silentLogger, warn: (message) => warnings.push(message) }
    preset = await bootPlaygroundPreset(appRoot, undefined, { ...options, logger })
    return warnings.filter((message) => message.includes('redirects/default'))
  }

  it('stop the start, naming refreshRedirects as the pipeline of its trigger', async () => {
    await expect(start({ pipelines: without((candidate) => candidate === 'refreshRedirects') })).rejects.toThrow(
      'the trigger on "delivery.pathsChanged" runs refreshRedirects, which stores no list after delivery.deliveredPaths',
    )
  })

  it.each(['listAutoRedirects', 'publishAllPages', 'removeAutoRedirect', 'renderRedirects', 'setRedirects'])(
    'stop the start, naming %s',
    async (name) => {
      await expect(start({ pipelines: without((candidate) => candidate === name) })).rejects.toThrow(
        new RegExp(
          `waitForDelivery is on, but no step in front of redirects\\.\\w+ in ${name}\\b.* writes deliveredPaths`,
        ),
      )
    },
  )

  it('start with a warning once the project publishes redirects at the move, and the admin claims no kept address', async () => {
    const modules: BootOptions['modules'] = (entries) =>
      entries.map((entry) =>
        entry.use === '@michaelthielemann/kestrel-redirects-default'
          ? { ...entry, config: { waitForDelivery: false } }
          : entry,
      )
    expect(await start({ modules })).toEqual([expect.stringContaining('before delivery/static has stored the page')])
    expect(movedPagesKeepAddress(preset?.kestrel.describe().pipelines ?? [])).toBe(false)
  })

  it('start without a warning as the preset composes them', async () => {
    expect(await start({})).toEqual([])
    expect(movedPagesKeepAddress(preset?.kestrel.describe().pipelines ?? [])).toBe(true)
  })
})
