import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import { en } from '../i18n/en'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import { uploadMessage } from '../actions/media'
import { fixOf, messageOf, plainText } from './display-text'
import { exportLines } from './export-messages'
import { transferRequestText } from './transfer'

const t = (key: string, params: Record<string, unknown> = {}) =>
  ((en as Readonly<Record<string, string>>)[key] ?? key).replace(/\{(\w+)\}/g, (match: string, name: string) =>
    params[name] != null ? String(params[name]) : match,
  )

const installed = boundaryCast<{ TRANSFER_REQUEST_REASONS: Readonly<Record<string, string>> }>(
  await import(
    /* @vite-ignore */ fileURLToPath(
      new URL('../../../../node_modules/@michaelthielemann/kestrel-transfer-default/dist/reasons.js', import.meta.url),
    )
  ),
  'host',
)

describe('a refusal reaches its own sentence', () => {
  it.each(Object.keys(installed.TRANSFER_REQUEST_REASONS).filter((reason) => reason !== 'unknown'))(
    'for a transfer request refused as %s',
    (reason) => {
      const said = transferRequestText(reason, t, (area) => area, 'export').message

      expect(said).not.toBe(en['transfer.refused.other'])
      expect(said).not.toContain('reason.')
      expect(said).not.toContain(t('reason.unknownCause'))
    },
  )

  const refused = (reason: string, step: string) =>
    new ApiError(409, 'media/default: something in English', 'CONFLICT', false, undefined, step, { reason })

  it.each(['stale', 'replace-in-progress', 'replace-disabled'])(
    'in the upload message of a replacement refused as %s',
    (reason) => {
      const said = plainText(uploadMessage(t, refused(reason, 'media.replace'), new File(['x'], 'a.png')))

      expect(said).toContain(t(`reason.media.${reason}`))
      expect(said).not.toContain('media/default')
    },
  )

  it('in the export line of an export the server could not write', () => {
    const exports = {
      indexes: { at: 1, entries: 0, error: 'late', reason: 'render-timeout' as const, skipped: false },
      llmsFull: null,
      search: null,
      data: null,
    }
    const [line] = exportLines(
      t,
      exports,
      { time: String, list: (items) => items.join() },
      { sitemap: true, robots: true, llmsFull: false, search: false, data: false },
    )

    expect(line?.cause).toBe(en['reason.delivery.render-timeout'])
  })
})

describe('the fix of a refused replacement', () => {
  it('is handed over apart from the message', () => {
    const said = uploadMessage(
      t,
      new ApiError(409, 'x', 'CONFLICT', false, undefined, 'media.replace', { reason: 'stale' }),
      new File(['x'], 'a.png'),
    )

    expect(fixOf(said)).toBe(en['reason.media.stale.fix'])
    expect(messageOf(said)).not.toContain(en['reason.media.stale.fix'])
  })
})
