import { registerEndpoint } from '@nuxt/test-utils/runtime'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema } from '#kestrel-admin/types/api'

/** Serves the pages `ids` to an account that may read them, which a link to one needs; returns what takes both back. */
export function serveReadablePages(schema: AdminSchema, ...ids: string[]): () => void {
  const before = schema.collections
  schema.collections = [...before, boundaryCast<AdminSchema['collections'][number]>({ name: 'pages', mode: 'multi', fields: {}, capabilities: { readAny: { method: 'GET', path: '/admin/pages/:id' } } }, 'json')]
  const endpoints = ids.map((id) => registerEndpoint(`/api/admin/pages/${id}`, { method: 'GET', handler: () => ({ id }) }))
  return () => {
    schema.collections = before
    for (const unregister of endpoints) unregister()
  }
}
