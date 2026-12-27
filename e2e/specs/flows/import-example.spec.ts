import { importContent, type ImportReport } from '../../../examples/import-content.ts'
import { isRecord, type Api, type Json } from '../../support/api.ts'
import { ADMIN, BASE_URL } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'

const IMPORTED_PATHS = ['/handbuch/erste-schritte', '/handbuch']
const IMPORT_FOLDER = 'legacy-import'
const LOCALES = ['de', 'en'] as const

function writableFields(settings: Json): Json {
  const fields: Json = {}
  for (const [key, value] of Object.entries(settings)) {
    if (!key.startsWith('_') && key !== 'id' && key !== 'createdAt' && key !== 'updatedAt')
      fields[key] = withoutResolvedPaths(value)
  }
  return fields
}

function withoutResolvedPaths(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutResolvedPaths)
  if (!isRecord(value)) return value
  const internal = value.type === 'internal'
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !(internal && (key === 'path' || key === 'broken')))
      .map(([key, entry]) => [key, withoutResolvedPaths(entry)]),
  )
}

async function readSettings(api: Api): Promise<Record<string, Json>> {
  const settings: Record<string, Json> = {}
  for (const locale of LOCALES) settings[locale] = writableFields(await api.call('GET', `/settings?locale=${locale}`))
  return settings
}

async function pageTree(api: Api): Promise<Json[]> {
  const items: unknown = (await api.call('GET', '/admin/pages/tree')).items
  return Array.isArray(items) ? items.filter(isRecord) : []
}

async function pageIdsAt(api: Api, paths: readonly string[]): Promise<string[]> {
  const tree = await pageTree(api)
  const ids: string[] = []
  for (const path of paths) {
    const entry = tree.find((candidate) => isRecord(candidate.paths) && candidate.paths.de === path)
    if (entry !== undefined && typeof entry.id === 'string') ids.push(entry.id)
  }
  return ids
}

async function importedMediaIds(api: Api): Promise<string[]> {
  const items: unknown = (await api.call('GET', `/media?folder=${IMPORT_FOLDER}&limit=200`)).items
  return Array.isArray(items)
    ? items.filter(isRecord).flatMap((item) => (typeof item.id === 'string' ? [item.id] : []))
    : []
}

async function removeImport(api: Api, settingsBefore: Record<string, Json>): Promise<void> {
  for (const locale of LOCALES) await api.write('PUT', '/settings', { ...settingsBefore[locale], locale })
  for (const id of await pageIdsAt(api, IMPORTED_PATHS)) await api.call('DELETE', `/pages/${id}`)
  for (const id of await importedMediaIds(api)) await api.call('DELETE', `/media/${id}`)
}

test('the example import creates media, a page with a subpage, a translation and a resolved link, and a second run creates nothing', async ({
  adminApi,
  visitor,
}) => {
  test.setTimeout(240_000)
  const settingsBefore = await readSettings(adminApi)
  const pagesBefore = (await pageTree(adminApi)).length
  const mediaBefore = (await adminApi.call('GET', '/media?limit=200')).total

  try {
    const options = { baseUrl: BASE_URL, username: ADMIN.username, password: ADMIN.password }
    const first: ImportReport = await importContent(options)
    expect(first.createdPages).toBe(2)
    expect(first.addedTranslations).toBe(1)
    expect(first.rewrittenBodies).toBe(1)
    expect(first.extendedNavigations).toBe(2)
    expect(first.published).toBe(true)

    const second = await importContent(options)
    expect(second).toEqual({
      ...first,
      createdPages: 0,
      addedTranslations: 0,
      rewrittenBodies: 0,
      extendedNavigations: 0,
    })

    expect(await pageTree(adminApi)).toHaveLength(pagesBefore + 2)
    expect(await importedMediaIds(adminApi)).toHaveLength(2)
    expect((await adminApi.call('GET', '/media?limit=200')).total).toBe(Number(mediaBefore) + 2)

    const parent = first.pages['page-100']
    const child = await adminApi.call('GET', `/admin/pages/${first.pages['page-101']}?locale=de`)
    expect(child.parent).toBe(parent)
    expect(JSON.stringify(child.body)).toContain(`kestrel:pages:${parent}`)
    const english = await adminApi.call('GET', `/admin/pages/${parent}?locale=en`)
    expect(english.slug).toBe('handbook')

    await expect
      .poll(async () => (await visitor.get('/handbuch/erste-schritte')).text(), { timeout: 30_000 })
      .toContain('href="/handbuch"')
    expect(await (await visitor.get('/handbuch/erste-schritte')).text()).not.toContain('data-kestrel-broken')
    expect((await visitor.get('/en/handbook')).status()).toBe(200)
  } finally {
    await removeImport(adminApi, settingsBefore)
  }

  expect(await readSettings(adminApi)).toEqual(settingsBefore)
  expect(await pageIdsAt(adminApi, IMPORTED_PATHS)).toEqual([])
  expect(await importedMediaIds(adminApi)).toEqual([])
})

test('the example import stops at a page it did not write and replaces its body only when told to', async ({
  adminApi,
}) => {
  test.setTimeout(240_000)
  const settingsBefore = await readSettings(adminApi)
  const options = { baseUrl: BASE_URL, username: ADMIN.username, password: ADMIN.password }

  try {
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'handbuch',
      title: 'Eigene Seite',
      status: 'published',
      body: [{ id: 'x1', type: 'prose', props: { body: '<p>Nicht vom Import.</p>' } }],
    })
    await expect(importContent(options)).rejects.toThrow('holds a body this import did not write')

    const [id] = await pageIdsAt(adminApi, ['/handbuch'])
    expect(JSON.stringify((await adminApi.call('GET', `/admin/pages/${id}?locale=de`)).body)).toContain(
      'Nicht vom Import.',
    )

    const report = await importContent({ ...options, overwriteExisting: true })
    expect(report.rewrittenBodies).toBe(2)
    expect(JSON.stringify((await adminApi.call('GET', `/admin/pages/${id}?locale=de`)).body)).toContain(
      'Alles zum Einstieg',
    )
  } finally {
    await removeImport(adminApi, settingsBefore)
  }

  expect(await readSettings(adminApi)).toEqual(settingsBefore)
  expect(await pageIdsAt(adminApi, IMPORTED_PATHS)).toEqual([])
  expect(await importedMediaIds(adminApi)).toEqual([])
})
