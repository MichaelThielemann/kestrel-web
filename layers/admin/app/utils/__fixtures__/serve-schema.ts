import { registerEndpoint } from '@nuxt/test-utils/runtime'
import { onTestFinished } from 'vitest'
import type { AdminSchema } from '#kestrel-admin/types/api'
import { useSchema } from '../../composables/useSchema'

const EMPTY: AdminSchema = { locales: { all: ['en'], primary: 'en', prefixPrimary: false }, collections: [], features: [], capabilities: {} }

/** Serves an empty admin schema with `members` until the test is over. */
export async function serveSchema(members: Partial<AdminSchema>): Promise<void> {
  const unregister = registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => ({ ...EMPTY, ...members }) })
  useSchema().clear()
  await useSchema().load()
  onTestFinished(() => {
    unregister()
    useSchema().clear()
  })
}
