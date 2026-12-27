import { describe, expect, it } from 'vitest'
import { presetModuleConfig } from '#kestrel/pipelines'
import type { PresetModuleConfigOptions } from '#kestrel/pipelines'
import { workingCopyRulesOf } from './workflows'

const status = { type: 'enum', options: ['draft', 'review', 'published'], required: true, localized: true }
const types = {
  pages: {
    kind: 'multi' as const,
    fields: { slug: { type: 'slug' }, title: { type: 'text', localized: true }, status },
  },
}

function modulesWith(workflow: PresetModuleConfigOptions['workflow'], workingCopy: boolean) {
  return presetModuleConfig({
    dataDir: '/srv/kestrel',
    blobstore: { use: '@michaelthielemann/kestrel-blobstore-filesystem', config: { root: '/srv/kestrel/blobs' } },
    model: { locales: ['de'], defaultLocale: 'de', types },
    features: ['revisions', 'workflow'],
    roles: { roles: { admin: ['*'] }, anonymous: [] },
    bootstrap: { username: 'admin', passwordHash: 'x' },
    ...(workflow === undefined ? {} : { workflow }),
    ...(workingCopy ? { revisions: { workingCopy: true } } : {}),
  })
}

describe('workingCopyRulesOf', () => {
  it('says a collection needs a second person when every transition into the live state names who may not apply', () => {
    expect(workingCopyRulesOf(modulesWith({ pages: 'review' }, true), types)).toEqual({ pages: { fourEyes: true } })
  })

  it('says a single person can apply under the default template, and lists nothing without working copies', () => {
    expect(workingCopyRulesOf(modulesWith({ pages: 'default' }, true), types)).toEqual({ pages: { fourEyes: false } })
    expect(workingCopyRulesOf(modulesWith({ pages: 'review' }, false), types)).toEqual({})
  })
})
