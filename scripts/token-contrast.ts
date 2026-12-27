import { fileURLToPath } from 'node:url'
import { dirname } from 'node:path'
import { compileString } from 'sass'

export type Role = 'text' | 'ui' | 'inactive-text' | 'decorative'

export interface Pair {
  name: string
  foreground: string
  background: string
  role: Role
}

export interface Measurement extends Pair {
  theme: string
  foregroundValue: string
  backgroundValue: string
  ratio: number
  threshold: number
  passes: boolean
}

export const THRESHOLDS: Record<Role, number> = { text: 4.5, ui: 3, 'inactive-text': 3, decorative: 0 }

export const TOKENS = fileURLToPath(new URL('../layers/admin/app/assets/scss/_tokens.scss', import.meta.url))

export const THEMES = ['light', 'dark', 'light-contrast', 'dark-contrast'] as const

export const PAIRS: Pair[] = [
  { name: 'body text on bg-canvas', foreground: '--k-text', background: '--k-bg-canvas', role: 'text' },
  { name: 'secondary text on bg-canvas', foreground: '--k-text-secondary', background: '--k-bg-canvas', role: 'text' },
  { name: 'body text on bg-surface', foreground: '--k-text', background: '--k-bg-surface', role: 'text' },
  {
    name: 'secondary text on bg-surface',
    foreground: '--k-text-secondary',
    background: '--k-bg-surface',
    role: 'text',
  },
  { name: 'body text on bg-subtle', foreground: '--k-text', background: '--k-bg-subtle', role: 'text' },
  { name: 'secondary text on bg-subtle', foreground: '--k-text-secondary', background: '--k-bg-subtle', role: 'text' },
  { name: 'body text on accent-tint', foreground: '--k-text', background: '--k-accent-tint', role: 'text' },
  {
    name: 'secondary text on accent-tint',
    foreground: '--k-text-secondary',
    background: '--k-accent-tint',
    role: 'text',
  },
  { name: 'body text on accent-tint-hover', foreground: '--k-text', background: '--k-accent-tint-hover', role: 'text' },
  {
    name: 'secondary text on accent-tint-hover',
    foreground: '--k-text-secondary',
    background: '--k-accent-tint-hover',
    role: 'text',
  },
  {
    name: 'body text on accent-tint-active',
    foreground: '--k-text',
    background: '--k-accent-tint-active',
    role: 'text',
  },
  {
    name: 'secondary text on accent-tint-active',
    foreground: '--k-text-secondary',
    background: '--k-accent-tint-active',
    role: 'text',
  },
  { name: 'body text on bg-active', foreground: '--k-text', background: '--k-bg-active', role: 'text' },
  { name: 'secondary text on bg-active', foreground: '--k-text-secondary', background: '--k-bg-active', role: 'text' },
  { name: 'muted text on bg-canvas', foreground: '--k-text-muted', background: '--k-bg-canvas', role: 'text' },
  { name: 'accent text on bg-canvas', foreground: '--k-accent', background: '--k-bg-canvas', role: 'text' },
  { name: 'visited link on bg-canvas', foreground: '--k-link-visited', background: '--k-bg-canvas', role: 'text' },
  { name: 'muted text on bg-surface', foreground: '--k-text-muted', background: '--k-bg-surface', role: 'text' },
  { name: 'accent text on bg-surface', foreground: '--k-accent', background: '--k-bg-surface', role: 'text' },
  { name: 'visited link on bg-surface', foreground: '--k-link-visited', background: '--k-bg-surface', role: 'text' },
  { name: 'muted text on bg-subtle', foreground: '--k-text-muted', background: '--k-bg-subtle', role: 'text' },
  { name: 'accent text on bg-subtle', foreground: '--k-accent', background: '--k-bg-subtle', role: 'text' },
  { name: 'visited link on bg-subtle', foreground: '--k-link-visited', background: '--k-bg-subtle', role: 'text' },
  { name: 'muted text on accent-tint', foreground: '--k-text-muted', background: '--k-accent-tint', role: 'text' },
  { name: 'accent text on accent-tint', foreground: '--k-accent', background: '--k-accent-tint', role: 'text' },
  { name: 'visited link on accent-tint', foreground: '--k-link-visited', background: '--k-accent-tint', role: 'text' },
  {
    name: 'accent text on selected row (hover)',
    foreground: '--k-accent-hover',
    background: '--k-accent-tint-hover',
    role: 'text',
  },
  {
    name: 'accent text on selected row (pressed)',
    foreground: '--k-accent-active',
    background: '--k-accent-tint-active',
    role: 'text',
  },
  { name: 'label on accent', foreground: '--k-on-accent', background: '--k-accent', role: 'text' },
  { name: 'label on accent-hover', foreground: '--k-on-accent', background: '--k-accent-hover', role: 'text' },
  { name: 'label on accent-active', foreground: '--k-on-accent', background: '--k-accent-active', role: 'text' },
  { name: 'danger text on bg-canvas', foreground: '--k-danger-text', background: '--k-bg-canvas', role: 'text' },
  { name: 'danger text on bg-surface', foreground: '--k-danger-text', background: '--k-bg-surface', role: 'text' },
  { name: 'danger text on bg-subtle', foreground: '--k-danger-text', background: '--k-bg-subtle', role: 'text' },
  { name: 'danger text on danger-tint', foreground: '--k-danger-text', background: '--k-danger-tint', role: 'text' },
  {
    name: 'danger text on danger-tint-active',
    foreground: '--k-danger-text',
    background: '--k-danger-tint-active',
    role: 'text',
  },
  { name: 'danger as text on bg-canvas', foreground: '--k-danger', background: '--k-bg-canvas', role: 'text' },
  { name: 'danger as text on bg-surface', foreground: '--k-danger', background: '--k-bg-surface', role: 'text' },
  { name: 'danger as text on bg-subtle', foreground: '--k-danger', background: '--k-bg-subtle', role: 'text' },
  { name: 'label on danger', foreground: '--k-on-danger', background: '--k-danger', role: 'text' },
  { name: 'label on danger-hover', foreground: '--k-on-danger', background: '--k-danger-hover', role: 'text' },
  { name: 'label on danger-active', foreground: '--k-on-danger', background: '--k-danger-active', role: 'text' },
  { name: 'success text on bg-canvas', foreground: '--k-success-text', background: '--k-bg-canvas', role: 'text' },
  { name: 'success text on bg-surface', foreground: '--k-success-text', background: '--k-bg-surface', role: 'text' },
  { name: 'success text on bg-subtle', foreground: '--k-success-text', background: '--k-bg-subtle', role: 'text' },
  {
    name: 'success text on success-tint',
    foreground: '--k-success-text',
    background: '--k-success-tint',
    role: 'text',
  },
  { name: 'success as text on bg-canvas', foreground: '--k-success', background: '--k-bg-canvas', role: 'text' },
  { name: 'success as text on bg-surface', foreground: '--k-success', background: '--k-bg-surface', role: 'text' },
  { name: 'label on success', foreground: '--k-on-success', background: '--k-success', role: 'text' },
  { name: 'label on success-hover', foreground: '--k-on-success', background: '--k-success-hover', role: 'text' },
  { name: 'label on success-active', foreground: '--k-on-success', background: '--k-success-active', role: 'text' },
  { name: 'warning text on bg-canvas', foreground: '--k-warning-text', background: '--k-bg-canvas', role: 'text' },
  { name: 'warning text on bg-surface', foreground: '--k-warning-text', background: '--k-bg-surface', role: 'text' },
  { name: 'warning text on bg-subtle', foreground: '--k-warning-text', background: '--k-bg-subtle', role: 'text' },
  {
    name: 'warning text on warning-tint',
    foreground: '--k-warning-text',
    background: '--k-warning-tint',
    role: 'text',
  },
  { name: 'label on warning', foreground: '--k-on-warning', background: '--k-warning', role: 'text' },
  { name: 'label on warning-hover', foreground: '--k-on-warning', background: '--k-warning-hover', role: 'text' },
  { name: 'label on warning-active', foreground: '--k-on-warning', background: '--k-warning-active', role: 'text' },
  { name: 'info text on info tint', foreground: '--k-info-text', background: '--k-info-tint', role: 'text' },
  { name: 'neutral badge text', foreground: '--k-neutral-text', background: '--k-neutral-tint', role: 'text' },
  { name: 'tooltip text', foreground: '--k-on-inverse', background: '--k-bg-inverse', role: 'text' },
  { name: 'search hit', foreground: '--k-text', background: '--k-highlight', role: 'text' },
  { name: 'current search hit', foreground: '--k-on-warning', background: '--k-highlight-current', role: 'text' },
  { name: 'selected text', foreground: '--k-text', background: '--k-selection-bg', role: 'text' },
  {
    name: 'label on media scrim',
    foreground: '--k-on-media',
    background: '--k-media-scrim over --k-bg-canvas',
    role: 'text',
  },
  {
    name: 'preview text on preview canvas',
    foreground: '--k-preview-text',
    background: '--k-preview-bg',
    role: 'text',
  },
  { name: 'control border on bg-canvas', foreground: '--k-border-strong', background: '--k-bg-canvas', role: 'ui' },
  { name: 'control border on bg-surface', foreground: '--k-border-strong', background: '--k-bg-surface', role: 'ui' },
  { name: 'control border on bg-subtle', foreground: '--k-border-strong', background: '--k-bg-subtle', role: 'ui' },
  { name: 'focus ring on bg-canvas', foreground: '--k-focus-ring', background: '--k-bg-canvas', role: 'ui' },
  { name: 'focus ring on bg-surface', foreground: '--k-focus-ring', background: '--k-bg-surface', role: 'ui' },
  { name: 'focus ring on bg-subtle', foreground: '--k-focus-ring', background: '--k-bg-subtle', role: 'ui' },
  { name: 'focus ring on accent-tint', foreground: '--k-focus-ring', background: '--k-accent-tint', role: 'ui' },
  {
    name: 'focus ring on accent-tint-active',
    foreground: '--k-focus-ring',
    background: '--k-accent-tint-active',
    role: 'ui',
  },
  { name: 'focus ring on bg-active', foreground: '--k-focus-ring', background: '--k-bg-active', role: 'ui' },
  { name: 'danger graphic on bg-canvas', foreground: '--k-danger', background: '--k-bg-canvas', role: 'ui' },
  { name: 'success graphic on bg-canvas', foreground: '--k-success', background: '--k-bg-canvas', role: 'ui' },
  { name: 'warning graphic on bg-canvas', foreground: '--k-warning-icon', background: '--k-bg-canvas', role: 'ui' },
  { name: 'icon on bg-canvas', foreground: '--k-text-muted', background: '--k-bg-canvas', role: 'ui' },
  { name: 'danger graphic on bg-surface', foreground: '--k-danger', background: '--k-bg-surface', role: 'ui' },
  { name: 'success graphic on bg-surface', foreground: '--k-success', background: '--k-bg-surface', role: 'ui' },
  { name: 'warning graphic on bg-surface', foreground: '--k-warning-icon', background: '--k-bg-surface', role: 'ui' },
  { name: 'icon on bg-surface', foreground: '--k-text-muted', background: '--k-bg-surface', role: 'ui' },
  { name: 'history lane 1 on surface', foreground: '--k-lane-1', background: '--k-bg-surface', role: 'ui' },
  { name: 'history lane 2 on surface', foreground: '--k-lane-2', background: '--k-bg-surface', role: 'ui' },
  { name: 'history lane 3 on surface', foreground: '--k-lane-3', background: '--k-bg-surface', role: 'ui' },
  { name: 'history lane 4 on surface', foreground: '--k-lane-4', background: '--k-bg-surface', role: 'ui' },
  { name: 'history lane 5 on surface', foreground: '--k-lane-5', background: '--k-bg-surface', role: 'ui' },
  { name: 'history lane 6 on surface', foreground: '--k-lane-6', background: '--k-bg-surface', role: 'ui' },
  {
    name: 'disabled label on bg-canvas',
    foreground: '--k-disabled-text',
    background: '--k-bg-canvas',
    role: 'inactive-text',
  },
  {
    name: 'disabled label on bg-surface',
    foreground: '--k-disabled-text',
    background: '--k-bg-surface',
    role: 'inactive-text',
  },
  {
    name: 'disabled label on bg-subtle',
    foreground: '--k-disabled-text',
    background: '--k-bg-subtle',
    role: 'inactive-text',
  },
  {
    name: 'set disabled control mark',
    foreground: '--k-disabled-bg',
    background: '--k-disabled-fill',
    role: 'inactive-text',
  },
  { name: 'separator on bg-canvas', foreground: '--k-border', background: '--k-bg-canvas', role: 'decorative' },
  { name: 'separator on bg-surface', foreground: '--k-border', background: '--k-bg-surface', role: 'decorative' },
]

interface Rgba {
  r: number
  g: number
  b: number
  a: number
}

function parseColor(value: string): Rgba | null {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim())
  if (hex) {
    const raw = hex[1] ?? ''
    const full = raw.length === 3 ? [...raw].map((c) => c + c).join('') : raw
    return {
      r: Number.parseInt(full.slice(0, 2), 16),
      g: Number.parseInt(full.slice(2, 4), 16),
      b: Number.parseInt(full.slice(4, 6), 16),
      a: 1,
    }
  }
  const fn = /^rgba?\(([^)]+)\)$/i.exec(value.trim())
  if (!fn) return null
  const parts = (fn[1] ?? '')
    .split(/[,/]/)
    .map((part) => part.trim())
    .filter(Boolean)
  const [r, g, b, a] = parts
  if (r === undefined || g === undefined || b === undefined) return null
  return { r: Number(r), g: Number(g), b: Number(b), a: a === undefined ? 1 : Number(a) }
}

function channel(value: number): number {
  const c = value / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

export function luminance(color: Rgba): number {
  return 0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b)
}

export function contrast(foreground: Rgba, background: Rgba): number {
  const front = foreground.a < 1 ? composite(foreground, background) : foreground
  const a = luminance(front)
  const b = luminance(background)
  const [light, dark] = a > b ? [a, b] : [b, a]
  return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05)
}

export function composite(front: Rgba, back: Rgba): Rgba {
  return {
    r: front.r * front.a + back.r * (1 - front.a),
    g: front.g * front.a + back.g * (1 - front.a),
    b: front.b * front.a + back.b * (1 - front.a),
    a: 1,
  }
}

const THEME_SOURCE = `
@use 'sass:map';
@use 'tokens';
$light: map.merge(map.merge(tokens.$scale, tokens.$light), tokens.$admin-light);
$dark: map.merge(map.merge($light, tokens.$dark), tokens.$admin-dark);
.light { @include tokens.emit($light); }
.dark { @include tokens.emit($dark); }
.light-contrast { @include tokens.emit(map.merge($light, tokens.$contrast-light)); }
.dark-contrast { @include tokens.emit(map.merge($dark, tokens.$contrast-dark)); }
`

/** Reads custom-property declarations of the top-level `.name { … }` blocks of a stylesheet. */
export function readThemes(css: string): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = {}
  for (const block of css.matchAll(/(?:^|\n)\.([a-z-]+)\s*\{([^{}]*)\}/g)) {
    const tokens: Record<string, string> = {}
    for (const declaration of (block[2] ?? '').split(';')) {
      const [name, ...rest] = declaration.split(':')
      const key = (name ?? '').trim()
      if (key.startsWith('--')) tokens[key] = rest.join(':').trim()
    }
    out[block[1] ?? ''] = tokens
  }
  return out
}

/** Every theme of the admin's token set, each with its full map of `--k-*` values. */
export function tokenThemes(): Record<string, Record<string, string>> {
  const css = compileString(THEME_SOURCE, { loadPaths: [dirname(TOKENS)] }).css
  const themes = readThemes(css)
  return Object.fromEntries(THEMES.map((theme) => [theme, themes[theme] ?? {}]))
}

function resolve(tokens: Record<string, string>, name: string, seen = new Set<string>()): string | null {
  if (seen.has(name)) return null
  seen.add(name)
  const value = tokens[name]
  if (value === undefined) return null
  const reference = /^var\(\s*(--[\w-]+)/.exec(value)
  if (reference) return resolve(tokens, reference[1] ?? '', seen)
  return value
}

function colorOf(tokens: Record<string, string>, expression: string): { value: string; color: Rgba } | null {
  const over = /^(--[\w-]+) over (--[\w-]+)$/.exec(expression)
  if (over) {
    const front = colorOf(tokens, over[1] ?? '')
    const back = colorOf(tokens, over[2] ?? '')
    if (!front || !back) return null
    const mixed = composite(front.color, back.color)
    return { value: `${front.value} over ${back.value}`, color: mixed }
  }
  const raw = resolve(tokens, expression)
  if (raw === null) return null
  const color = parseColor(raw)
  return color ? { value: raw, color } : null
}

export function tokenContrast(tokens: Record<string, string>, foreground: string, background: string): number {
  const front = colorOf(tokens, foreground)
  const back = colorOf(tokens, background)
  if (!front || !back) throw new Error(`Cannot resolve ${foreground} or ${background}`)
  const a = luminance(front.color)
  const b = luminance(back.color)
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

export function measure(themes: Record<string, Record<string, string>> = tokenThemes()): Measurement[] {
  const out: Measurement[] = []
  for (const [theme, tokens] of Object.entries(themes)) {
    for (const pair of PAIRS) {
      const foreground = colorOf(tokens, pair.foreground)
      const background = colorOf(tokens, pair.background)
      if (!foreground || !background)
        throw new Error(`${theme}: unknown token in pair "${pair.name}" (${pair.foreground} on ${pair.background})`)
      const ratio = Math.round(contrast(foreground.color, background.color) * 100) / 100
      const threshold = THRESHOLDS[pair.role]
      out.push({
        ...pair,
        theme,
        foregroundValue: foreground.value,
        backgroundValue: background.value,
        ratio,
        threshold,
        passes: ratio >= threshold,
      })
    }
  }
  return out
}

export function markdownTable(measurements: Measurement[]): string {
  const lines = ['| Pair | Foreground | Background | Required | Light | Dark |', '|---|---|---|---|---|---|']
  for (const pair of PAIRS) {
    const light = measurements.find((m) => m.theme === 'light' && m.name === pair.name)
    const dark = measurements.find((m) => m.theme === 'dark' && m.name === pair.name)
    if (!light || !dark) continue
    const required = light.threshold === 0 ? 'decorative' : `${light.threshold}:1`
    const cell = (m: Measurement): string => `${m.foregroundValue} on ${m.backgroundValue} — ${m.ratio.toFixed(2)}:1`
    lines.push(
      `| ${pair.name} | \`${pair.foreground}\` | \`${pair.background}\` | ${required} | ${cell(light)} | ${cell(dark)} |`,
    )
  }
  return lines.join('\n')
}

export function markdownTableByTheme(measurements: Measurement[]): string {
  const lines = [
    '| Theme | Pair | Foreground | Background | Ratio | Required | Result |',
    '|---|---|---|---|---|---|---|',
  ]
  for (const m of measurements) {
    const required = m.threshold === 0 ? 'decorative' : `${m.threshold}:1`
    const result = m.threshold === 0 ? '—' : m.passes ? 'pass' : 'FAIL'
    lines.push(
      `| ${m.theme} | ${m.name} | \`${m.foreground}\` ${m.foregroundValue} | \`${m.background}\` ${m.backgroundValue} | ${m.ratio.toFixed(2)}:1 | ${required} | ${result} |`,
    )
  }
  return lines.join('\n')
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const measurements = measure()
  console.log(markdownTable(measurements))
  const failed = measurements.filter((m) => !m.passes)
  console.log(`\n${measurements.length} pairs, ${failed.length} below threshold`)
  if (failed.length > 0) process.exitCode = 1
}
