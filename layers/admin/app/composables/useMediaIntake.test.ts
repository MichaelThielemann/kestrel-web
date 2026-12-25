import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import { fakeDeps } from '../actions/__fixtures__/fake-deps'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import { de } from '../i18n/de'
import { fixOf, messageOf } from '../utils/display-text'
import { useMediaIntake } from './useMediaIntake'

describe('dropped folders that could not be created', () => {
  it('keeps what to do beside the grouped causes', async () => {
    const busy = new ApiError(429, 'too many requests', 'RATE_LIMITED', true)
    const { deps } = fakeDeps([busy, busy])
    const intake = useMediaIntake({
      deps: { ...deps, t: catalogTranslate('de') },
      ops: { setBusy: vi.fn(), busy: () => false, setError: vi.fn() },
      refresh: vi.fn(() => undefined),
      folder: ref(''),
      error: ref(null),
      canUpload: () => true,
      canCreateFolder: () => true,
      folderExists: () => false,
      ensureUploadLimit: () => Promise.resolve(undefined),
      enqueueUploads: () => Promise.resolve(undefined),
    })

    await intake.onDropResult({ uploads: [], folders: ['a', 'b'], renamed: [], dirs: [] })

    const text = intake.folderFailure.value!.text
    expect(messageOf(text)).toContain(de['error.status.429'])
    expect(fixOf(text)).toBe(de['error.status.429.fix'])
  })
})
