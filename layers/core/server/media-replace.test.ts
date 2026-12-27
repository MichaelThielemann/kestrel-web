import { readFileSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { blankPng, gradientPng } from '../../../e2e/support/png'
import { bootPlaygroundPreset, type BootedPreset } from './__fixtures__/boot-preset'
import { tempDir } from '../../../test-setup/temp-dir.ts'

function objectOf(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null) throw new Error(`expected an object, got ${String(value)}`)
  return { ...value }
}

describe('replacing a media file', () => {
  let appRoot: string
  let preset: BootedPreset | undefined

  beforeEach(() => {
    appRoot = tempDir('kestrel-web-media-replace-')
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

  async function boot(): Promise<{ headers: Record<string, string>; booted: BootedPreset }> {
    const booted = await bootPlaygroundPreset(appRoot)
    preset = booted
    return { booted, headers: await booted.login('admin', 'change-me') }
  }

  function upload(
    booted: BootedPreset,
    headers: Record<string, string>,
    filename: string,
    contentType: string,
    data: Uint8Array,
  ) {
    return booted.call('uploadMedia', 'POST /media', {
      headers,
      files: [{ field: 'file', filename, contentType, data }],
    })
  }

  function replace(
    booted: BootedPreset,
    headers: Record<string, string>,
    id: string,
    filename: string,
    contentType: string,
    data: Uint8Array,
  ) {
    return booted.call('replaceMedia', 'PUT /media/:id/file', {
      headers,
      params: { id },
      files: [{ field: 'file', filename, contentType, data }],
    })
  }

  it('puts the new bytes under the same id and URL, and serves the original for revalidation', async () => {
    const { booted, headers } = await boot()
    const first = objectOf(
      (await upload(booted, headers, 'hero.png', 'image/png', new Uint8Array(gradientPng(16, 16)))).result,
    )
    const next = new Uint8Array(blankPng(32, 24))

    const run = await replace(booted, headers, String(first.id), 'other-name.png', 'image/png', next)

    expect(run.status, run.error).toBe(200)
    const replaced = objectOf(run.result)
    expect(replaced).toMatchObject({
      id: first.id,
      path: first.path,
      filename: 'hero.png',
      width: 32,
      height: 24,
      size: next.byteLength,
    })
    expect(replaced.updatedAt).toBeGreaterThan(Number(first.updatedAt))
    const copy = resolve(appRoot, 'blobs', 'site', `.${String(first.path)}`)
    expect(readFileSync(copy).equals(Buffer.from(next))).toBe(true)

    const served = await booted.call('serveMediaFile', 'GET /media/:id/:name', {
      params: { id: String(first.id), name: 'hero.png' },
    })
    const answered = objectOf(objectOf(served.result).headers)
    expect(answered['cache-control']).toMatch(/no-cache/)
    expect(answered.etag).toMatch(/^"[0-9a-f]{64}"$/)
  })

  it('refuses a file of another type and leaves the stored one alone', async () => {
    const { booted, headers } = await boot()
    const first = objectOf(
      (await upload(booted, headers, 'hero.png', 'image/png', new Uint8Array(gradientPng(16, 16)))).result,
    )

    const run = await replace(
      booted,
      headers,
      String(first.id),
      'doc.pdf',
      'application/pdf',
      new TextEncoder().encode('%PDF-1.4\n%%EOF\n'),
    )

    expect(run.status).toBe(415)
    expect(objectOf(run.details)).toMatchObject({ reason: 'type-mismatch', expected: 'image/png' })
    const copy = resolve(appRoot, 'blobs', 'site', `.${String(first.path)}`)
    expect(readFileSync(copy).equals(Buffer.from(gradientPng(16, 16)))).toBe(true)
  })

  it('answers 200 and changes nothing for the same bytes', async () => {
    const { booted, headers } = await boot()
    const bytes = new Uint8Array(gradientPng(16, 16))
    const first = objectOf((await upload(booted, headers, 'hero.png', 'image/png', bytes)).result)

    const run = await replace(booted, headers, String(first.id), 'hero.png', 'image/png', bytes)

    expect(run.status).toBe(200)
    expect(objectOf(run.result).updatedAt).toBe(first.updatedAt)
  })

  it('answers 404 for an id that does not exist', async () => {
    const { booted, headers } = await boot()
    const run = await replace(booted, headers, 'missing', 'hero.png', 'image/png', new Uint8Array(gradientPng(16, 16)))
    expect(run.status).toBe(404)
  })
})
