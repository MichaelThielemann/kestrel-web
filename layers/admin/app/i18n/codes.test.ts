import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { PURGE_REASON_CODES } from '../actions/mediaTrash'
import { DELETE_STARTED_FIXES, PURGE_KEYS, SKIP_REASON_KEYS } from '../utils/media-removal'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { CORRECTION_CHANGES } from '@michaelthielemann/kestrel-contracts/helpers/identifiers'
import type { LengthKind } from '../utils/length-limits'
import { imageFailureKeys } from '../utils/image-failures'
import { MISSING_DATA_CAUSE_KEYS } from '../utils/render-failure'
import { redirectRuleError } from '../utils/redirect-rule-errors'
import { replicationNoteView } from '../utils/replication-notes'
import { isMarkupReason } from '../utils/reason-text'
import { serverReasonKeys, type ReasonArea } from '../utils/server-reasons'
import { TRANSFER_LIMIT_NAMES } from '../utils/transfer'
import { omissionKey } from '../utils/trash-omissions'
import { de } from './de'
import { en } from './en'

const scope = fileURLToPath(new URL('../../../../node_modules/@michaelthielemann/', import.meta.url))
const packages = fileURLToPath(new URL('../../../../packages/', import.meta.url))
const DECLARATION = /export declare const ([A-Z][A-Z0-9_]*_(?:CODES|REASONS)|TRANSFER_LIMITS)\b/g
const SOURCE_EXPORT = /export const ([A-Z][A-Z0-9_]*_(?:CODES|REASONS)|TRANSFER_LIMITS)\b/g
const NOT_SOURCE = /(^|\/)(node_modules|dist|template|__[a-z_]+__)\/|\.(d|test)\.ts$/
const DATA_TIME = 'holds the data of 2026-03-04T05:06:07.000Z'
const FILE_REFUSALS = new Set([
  'archive',
  'format',
  'format-version',
  'invalid-entry',
  'duplicate-id',
  'checksum',
  'limit',
  'unsupported',
  'withheld-fields',
])
const refusalKeys = (code: string) => [
  `transfer.refused.${code}`,
  `transfer.refused.${code}.area`,
  ...(FIXED_REFUSALS.has(code) ? [`transfer.refused.${code}.fix`] : []),
  ...(code === 'forbidden' ? ['transfer.refused.forbidden.fix.area'] : []),
]
const FIXED_REFUSALS = new Set([
  'limit',
  'forbidden',
  'expired',
  'model',
  'route',
  'plan',
  'attempts',
  'not-a-reference',
  'kept-changing',
  'media-file-missing',
  'withheld-fields',
])
const CORRECTED_KEYS: Readonly<Record<string, string[]>> = {
  corrected: ['corrections.importLead'],
  'corrected-more': ['corrections.counts', ...CORRECTION_CHANGES.map((change) => `corrections.count.${change}`)],
}
const ENTRY_FAILURES: Readonly<Record<string, string[]>> = {
  'invalid-entry': ['transfer.failure.VALIDATION', 'transfer.failure.VALIDATION.fields'],
}
const ENTRY_ALIASES: Record<string, string> = { differs: 'changed', unknown: 'unknownCheck' }

interface Wording {
  keysOf: (code: string) => string[]
  belongs: (key: string) => boolean
}

const limitKeys = (code: string) =>
  TRANSFER_LIMIT_NAMES.has(code)
    ? [
        `transfer.limit.${code}`,
        `transfer.limit.${code}.fix`,
        `transfer.limit.${code}.adminFix`,
        ...(code === 'maxEntryBytes' ? [`transfer.limit.${code}.area`, `transfer.limit.${code}.line`] : []),
      ]
    : []
const purgeKeys = (reason: string): string[] => Object.values(PURGE_KEYS[PURGE_REASON_CODES[reason] ?? ''] ?? {})
const skipKeys = (reason: string): string[] =>
  [SKIP_REASON_KEYS[reason], ...(reason === 'delete_started' ? Object.values(DELETE_STARTED_FIXES) : [])].filter(
    (key) => key !== undefined,
  )

const TOO_LONG_KEYS: Partial<Record<ReasonArea, LengthKind[]>> = {
  media: ['folder', 'subfolder', 'fileName', 'tool', 'model'],
  authn: ['username', 'role', 'code'],
  bulk: ['folder'],
}
const tooLongKeys = (area: ReasonArea) =>
  [...(TOO_LONG_KEYS[area] ?? []), 'other'].flatMap((kind) => [`tooLong.${kind}`, `tooLong.${kind}.fix`])

const COUNTED_KEYS: Readonly<Record<string, string[]>> = {
  'reason.authn.role-beyond-rights': ['one', 'other'].map(
    (number) => `reason.authn.role-beyond-rights.counted_${number}`,
  ),
  'reason.content.undeclared': ['counted', 'unhidden'].flatMap((form) =>
    ['one', 'other'].map((number) => `reason.content.undeclared.${form}_${number}`),
  ),
}

const reasons = (area: ReasonArea): Wording => ({
  keysOf: (code) => {
    if (code === 'too-long') return tooLongKeys(area)
    if (area !== 'kept' && code.startsWith('kept-')) return reasons('kept').keysOf(code)
    const { cause, fix, adminFix, named } = serverReasonKeys(area, code)
    if (cause !== `reason.${area}.${code}`) return []
    return [cause, fix, adminFix, named?.cause, ...(COUNTED_KEYS[cause] ?? [])].filter((key) => key !== undefined)
  },
  belongs: (key) => key.startsWith(`reason.${area}.`),
})

const RUN_REFUSAL = /^reason\.delivery\.paths-(building|failed|stopping)/

const DRAWING_REASON = 'markup-too-deep'

const wordings: Record<string, Wording> = {
  AUTHN_REASONS: reasons('authn'),
  AUTHZ_REASONS: reasons('authz'),
  CONTENT_REASONS: {
    keysOf: (code) => reasons(isMarkupReason(code) ? 'markup' : 'content').keysOf(code),
    belongs: reasons('content').belongs,
  },
  KEPT_REASONS: reasons('kept'),
  OMISSION_REASONS: {
    keysOf: (code) => [omissionKey(code)].filter((key) => key === `trash.omitted.${code}`),
    belongs: (key) => key.startsWith('trash.omitted.') && key !== 'trash.omitted.other',
  },
  STORAGE_REASONS: reasons('storage'),
  MARKUP_REASONS: {
    keysOf: (code) => [
      ...reasons('markup').keysOf(code),
      ...(code === DRAWING_REASON ? reasons('svg').keysOf(code) : []),
    ],
    belongs: reasons('markup').belongs,
  },
  SVG_REASONS: {
    keysOf: reasons('svg').keysOf,
    belongs: (key) => reasons('svg').belongs(key) && !key.startsWith(`reason.svg.${DRAWING_REASON}`),
  },
  RESTART_REASONS: { keysOf: (code) => [serverReasonKeys('storage', code).cause], belongs: () => false },
  REVISIONS_REASONS: reasons('revisions'),
  DELIVERY_REASONS: {
    keysOf: (code) => reasons(code.startsWith('storage-') ? 'storage' : 'delivery').keysOf(code),
    belongs: (key) => reasons('delivery').belongs(key) && !RUN_REFUSAL.test(key),
  },
  PUBLISH_ALL_REASONS: { keysOf: reasons('delivery').keysOf, belongs: (key) => RUN_REFUSAL.test(key) },
  MEDIA_REASONS: reasons('media'),
  TRANSFER_REQUEST_REASONS: {
    keysOf: (code) => (FILE_REFUSALS.has(code) ? refusalKeys(code) : reasons('transfer').keysOf(code)),
    belongs: reasons('transfer').belongs,
  },
  TRANSFER_JOB_REASONS: {
    keysOf: (code) =>
      code === 'file-missing'
        ? ['transfer.refused.file-missing', 'transfer.refused.file-missing.fix', 'transfer.import.failed.file-missing']
        : refusalKeys(code === 'unknown' ? 'other' : code),
    belongs: () => false,
  },
  TRANSFER_ENTRY_REASONS: {
    keysOf: (code) =>
      CORRECTED_KEYS[code] ??
      ENTRY_FAILURES[code] ?? [
        `transfer.reason.${ENTRY_ALIASES[code] ?? code}`,
        ...(code === 'no-outcome' ? ['transfer.reason.no-outcome.check', 'transfer.reason.no-outcome.fix'] : []),
        ...(code === 'links-no-outcome' ? ['transfer.reason.links-no-outcome.fix'] : []),
        ...(code === 'media-file-missing' ? ['transfer.reason.media-file-missing.fix'] : []),
      ],
    belongs: (key) =>
      key.startsWith('transfer.reason.') &&
      key !== 'transfer.reason.other' &&
      key !== 'transfer.reason.replacing' &&
      key !== 'transfer.reason.matches',
  },
  TRANSFER_LIMITS: {
    keysOf: (code) => (code === 'maxOpenUploads' ? reasons('transfer').keysOf('too-many-uploads') : limitKeys(code)),
    belongs: (key) => key.startsWith('transfer.limit.'),
  },
  PURGE_FAILURE_REASONS: {
    keysOf: purgeKeys,
    belongs: () => false,
  },
  TRASH_SKIP_REASONS: {
    keysOf: skipKeys,
    belongs: (key) => key.startsWith('media.trash.reason.') && key !== 'media.trash.reason.referenced',
  },
  SITE_REASONS: reasons('site'),
  WORKFLOW_REASONS: reasons('workflow'),
  BULK_REQUEST_REASONS: reasons('bulk'),
  BULK_ENTRY_REASONS: reasons('bulkEntry'),
  BULK_STOP_CODES: reasons('bulkStop'),
  IMAGE_FAILURE_CODES: {
    keysOf: (code) => {
      const { cause, fix, editorFix } = imageFailureKeys(code)
      if (code === 'unknown') return [cause]
      if (cause !== `images.failure.${code}`) return []
      return [cause, fix, editorFix].filter((key) => key !== undefined)
    },
    belongs: (key) =>
      key.startsWith('images.failure.') || key.startsWith('images.fix.') || key.startsWith('images.fixEditor.'),
  },
  REPLICATION_NOTE_CODES: {
    keysOf: (code) => {
      const facts = [
        {},
        { failing: false },
        ...['storage-full', 'storage-read-only', 'storage-access-denied', 'storage-io-failed', 'storage-unknown'].map(
          (reason) => ({ reason, failing: true }),
        ),
      ]
      const keys = facts.flatMap((fact) => [
        replicationNoteView(code, '', fact).summaryKey,
        replicationNoteView(code, DATA_TIME, fact).summaryKey,
      ])
      return [...new Set(keys)].filter((key) => key.startsWith(`replication.notes.${code}`))
    },
    belongs: (key) =>
      key.startsWith('replication.notes.') &&
      key !== 'replication.notes.unknown' &&
      !key.startsWith('replication.notes.write-back-failed.fix.'),
  },
  MISSING_DATA_CODES: {
    keysOf: (code) =>
      Object.entries(MISSING_DATA_CAUSE_KEYS)
        .filter(([known]) => known === code)
        .map(([, key]) => key),
    belongs: (key) => key.startsWith('editorStatus.failure.noData'),
  },
  REDIRECT_RULE_REASONS: {
    keysOf: (code) => {
      const keys = (['from', 'to', 'status', undefined] as const).flatMap((field) =>
        [{ path: '/a' }, {}].flatMap((path) => {
          const said = redirectRuleError((key) => key, {
            reason: code,
            ...(field === undefined ? {} : { field }),
            ...path,
          })
          return [said?.text, said?.fix]
        }),
      )
      return [...new Set(keys.filter((key) => key !== undefined))]
    },
    belongs: (key) => key.startsWith('redirects.reason.'),
  },
}

function declarations(dir: string): { list: string; file: string }[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.d.ts'))
    .flatMap((file) =>
      [...readFileSync(join(dir, file), 'utf8').matchAll(DECLARATION)].map((match) => ({
        list: match[1]!,
        file: join(dir, file.replace(/\.d\.ts$/, '.js')),
      })),
    )
}

function sourceLists(dir: string): { list: string; file: string }[] {
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.ts') && !NOT_SOURCE.test(file))
    .flatMap((file) =>
      [...readFileSync(join(dir, file), 'utf8').matchAll(SOURCE_EXPORT)].map((match) => ({
        list: match[1]!,
        file: join(dir, file),
      })),
    )
}

const own = readdirSync(packages).map((dir) => {
  const manifest: unknown = JSON.parse(readFileSync(join(packages, dir, 'package.json'), 'utf8'))
  const name = typeof manifest === 'object' && manifest !== null && 'name' in manifest ? String(manifest.name) : dir
  return { name: name.replace('@michaelthielemann/', ''), dir: join(packages, dir) }
})

const installed = readdirSync(scope).filter(
  (name) => (name === 'kestrel' || name.startsWith('kestrel-')) && !own.some((pkg) => pkg.name === name),
)

const lists = [
  ...installed.flatMap((name) => declarations(join(scope, name, 'dist')).map((found) => ({ name, ...found }))),
  ...own.flatMap(({ name, dir }) => sourceLists(dir).map((found) => ({ name, ...found }))),
]

async function codesOf(list: string, file: string): Promise<string[]> {
  const exports: unknown = await import(/* @vite-ignore */ file)
  const value: unknown = typeof exports === 'object' && exports !== null ? Reflect.get(exports, list) : undefined
  if (Array.isArray(value) || value instanceof Set) return [...value].map(String)
  if (typeof value === 'object' && value !== null) return Object.keys(value)
  throw new Error(`${list} is declared but not exported by ${file}`)
}

const catalogs = { en: Object.keys(en), de: Object.keys(de) }

describe('the code lists the installed kestrel packages export under a name ending in _CODES or _REASONS, and TRANSFER_LIMITS', () => {
  it('finds the lists the admin words', () => {
    expect(lists.map(({ list }) => list)).toEqual(expect.arrayContaining(Object.keys(wordings)))
  })

  it('reads at least one code from each list', async () => {
    for (const { list, file } of lists) expect((await codesOf(list, file)).length, list).toBeGreaterThan(0)
  })

  it.each(lists)(
    'has a text for every code of $list of $name in German and English, and no text without a code',
    async ({ list, file }) => {
      const wording = wordings[list]
      expect(wording, `the admin has no wording for the list ${list}`).toBeDefined()
      const keys = new Map((await codesOf(list, file)).map((code) => [code, wording!.keysOf(code)]))
      const used = new Set([...keys.values()].flat())
      for (const [lang, catalog] of Object.entries(catalogs)) {
        const missing = [...keys]
          .filter(([, own]) => own.length === 0 || own.some((key) => !catalog.includes(key)))
          .map(([code]) => code)
        expect(missing, `${lang}: codes without a text`).toEqual([])
        expect(
          catalog.filter((key) => wording!.belongs(key) && !used.has(key)),
          `${lang}: texts without a code`,
        ).toEqual([])
      }
    },
  )
})
