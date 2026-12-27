import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const TOKENS = readFileSync(fileURLToPath(new URL('./_tokens.scss', import.meta.url)), 'utf8')
const ADMIN_INTERNAL = /^(media-|on-media|preview-|qr-|lane-)/

const PUBLIC_NAMES = [
  'accent',
  'accent-active',
  'accent-hover',
  'accent-tint',
  'accent-tint-active',
  'accent-tint-hover',
  'bg-active',
  'bg-canvas',
  'bg-inverse',
  'bg-subtle',
  'bg-surface',
  'border',
  'border-strong',
  'danger',
  'danger-active',
  'danger-hover',
  'danger-text',
  'danger-tint',
  'danger-tint-active',
  'disabled-bg',
  'disabled-border',
  'disabled-fill',
  'disabled-text',
  'duration',
  'ease',
  'focus-offset',
  'focus-ring',
  'focus-width',
  'font',
  'font-mono',
  'h-bar',
  'h-control',
  'h-control-sm',
  'h-nav',
  'h-panel-head',
  'h-row',
  'h-row-lg',
  'h-status',
  'h-target-min',
  'highlight',
  'highlight-current',
  'icon-lg',
  'icon-md',
  'icon-sm',
  'icon-stroke',
  'icon-xs',
  'info',
  'info-text',
  'info-tint',
  'leading-lg',
  'leading-md',
  'leading-sm',
  'leading-xl',
  'line',
  'line-strong',
  'link-visited',
  'neutral-text',
  'neutral-tint',
  'on-accent',
  'on-danger',
  'on-info',
  'on-inverse',
  'on-success',
  'on-warning',
  'overlay',
  'radius-full',
  'radius-lg',
  'radius-md',
  'radius-sm',
  'selection-bg',
  'shadow-drag',
  'shadow-popover',
  'space-10',
  'space-12',
  'space-16',
  'space-2',
  'space-20',
  'space-24',
  'space-4',
  'space-6',
  'space-8',
  'success',
  'success-active',
  'success-hover',
  'success-text',
  'success-tint',
  'text',
  'text-lg',
  'text-md',
  'text-muted',
  'text-secondary',
  'text-sm',
  'text-xl',
  'w-content',
  'w-folders',
  'w-inspector',
  'w-rail',
  'w-rail-collapsed',
  'w-rail-max',
  'w-rail-min',
  'w-structure',
  'warning',
  'warning-active',
  'warning-hover',
  'warning-icon',
  'warning-text',
  'warning-tint',
  'weight-bold',
  'weight-medium',
  'weight-regular',
  'weight-semibold',
  'z-dialog',
  'z-dropdown',
  'z-overlay',
  'z-popover',
  'z-session',
  'z-toast',
]

const APP = fileURLToPath(new URL('../../', import.meta.url))

function styleSources(): { name: string; text: string }[] {
  return readdirSync(APP, { recursive: true, encoding: 'utf8' })
    .filter((name) => /\.(vue|scss)$/.test(name))
    .map((name) => ({ name, text: readFileSync(`${APP}${name}`, 'utf8') }))
}

describe('public admin tokens', () => {
  it('keeps every --k-* name that project components may read', () => {
    const declared = new Set([...TOKENS.matchAll(/^\s+'([a-z0-9-]+)':/gm)].map((match) => match[1]))
    const gone = PUBLIC_NAMES.filter((name) => !declared.has(name)).map((name) => `--k-${name}`)
    expect(
      gone,
      'removing or renaming a public --k-* token breaks project components: it needs a Breaking entry in CHANGELOG.md and a new major',
    ).toEqual([])
  })

  it('lists every declared token either here or as admin-internal', () => {
    const declared = [...new Set([...TOKENS.matchAll(/^\s+'([a-z0-9-]+)':/gm)].map((match) => match[1] ?? ''))]
    const unlisted = declared.filter((name) => !ADMIN_INTERNAL.test(name) && !PUBLIC_NAMES.includes(name))
    expect(unlisted, 'a new token is public unless it is admin-internal: add it to PUBLIC_NAMES').toEqual([])
  })

  it('reads no --k-* name without a fallback that is not declared, so no declaration is dropped as invalid', () => {
    const declared = new Set([...TOKENS.matchAll(/^\s+'([a-z0-9-]+)':/gm)].map((match) => match[1]))
    const unknown = styleSources().flatMap(({ name, text }) =>
      [...text.matchAll(/var\(--k-([a-z0-9-]+)\)/g)]
        .filter((match) => !declared.has(match[1]) && !text.includes(`--k-${match[1]}:`))
        .map((match) => `${name}: --k-${match[1]}`),
    )
    expect(unknown).toEqual([])
  })
})
