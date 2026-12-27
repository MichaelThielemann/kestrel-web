import { afterEach, describe, expect, it } from 'vitest'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import { holdSystemManager } from '../utils/reason-text'
import { uploadMessage } from './media'

const t = (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key)
const refused = new ApiError(
  422,
  'media/default: raise maxFoo in /etc/kestrel',
  'VALIDATION',
  false,
  undefined,
  'media.upload',
  { reason: 'mystery' },
)

describe('the server text of an upload refused for a reason the admin does not know', () => {
  afterEach(() => holdSystemManager(false))

  it('is told to who may manage the system', () => {
    holdSystemManager(true)

    expect(uploadMessage(t, refused, new File(['x'], 'a.png'))).toEqual({
      message: 'reason.unknownCause',
      technical: [{ text: 'raise maxFoo in /etc/kestrel', server: true }],
      unworded: 'all',
    })
  })

  it('sends who may manage the system to the server log when the answer carries no text', () => {
    holdSystemManager(true)
    const bare = new ApiError(422, '', 'VALIDATION', false, undefined, 'media.upload', { reason: 'mystery' })

    expect(uploadMessage(t, bare, new File(['x'], 'a.png'))).toEqual({
      message: 'reason.unknownCause reason.details.admin',
      unworded: 'all',
    })
  })

  it('is kept from anybody else', () => {
    holdSystemManager(false)

    expect(uploadMessage(t, refused, new File(['x'], 'a.png'))).toEqual({
      message: 'reason.unknownCause',
      fix: 'reason.details.editor',
      technical: [],
      unworded: 'all',
    })
  })
})
