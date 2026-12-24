import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import { en } from '../i18n/en'
import { reasonText } from './reason-text'
import { transferRequestText } from './transfer'

const t = (key: string, params: Record<string, unknown> = {}) =>
  ((en as Readonly<Record<string, string>>)[key] ?? key).replace(/\{(\w+)\}/g, (match: string, name: string) => (params[name] != null ? String(params[name]) : match))

const installed = boundaryCast<{ TRANSFER_REQUEST_REASONS: Readonly<Record<string, string>> }>(await import(/* @vite-ignore */ fileURLToPath(new URL('../../../../node_modules/@michaelthielemann/kestrel-transfer-default/dist/reasons.js', import.meta.url))), 'host')

describe('a refusal reaches its own sentence', () => {
  it.each(Object.keys(installed.TRANSFER_REQUEST_REASONS).filter((reason) => reason !== 'unknown'))('for a transfer request refused as %s', (reason) => {
    const said = transferRequestText(reason, t, (area) => area, 'export').message

    expect(said).not.toBe(en['transfer.refused.other'])
    expect(said).not.toContain('reason.')
    expect(said).not.toContain(t('reason.unknownCause'))
  })

  it.each([
    ['delivery.export', 'render-timeout', 'reason.delivery.render-timeout'],
    ['media.replace', 'stale', 'reason.media.stale'],
    ['transfer.startExport', 'export-running', 'reason.transfer.export-running'],
  ] as const)('for %s refused as %s', (step, reason, key) => {
    expect(reasonText(t, { step, details: { reason } })?.message).toBe(en[key])
  })
})
