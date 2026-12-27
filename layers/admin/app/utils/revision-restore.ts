import type { ApiErrorDetails, BlockNode, RestoreReport } from '#kestrel-admin/types/api'
import type { SerializedBlock } from '#kestrel-admin/types/kestrel'
import { BLOCK_ALIASES_FIELD } from './block-fields'
import { slugFromWire, type StartPage } from './edit-form'
import { humanizeFieldName } from './humanize'
import { resolveLocalized } from './localized'
import { withoutNullBranch } from './schema-problems'
import { segmentsOf } from './refusal-lines'
import type { UnreadText } from './unread-text'
import { diffRevision } from './revision-diff'
import { visibilityChanges } from './revision-block-diff'
import { asBlocks } from './revision-normalize'

export function fieldNames(fields: readonly string[] | undefined, labels: Record<string, string>): string[] {
  return (fields ?? []).map((field) => labels[field] ?? humanizeFieldName(field))
}

export function hasRestoreGap(report: RestoreReport | undefined): boolean {
  return (report?.dropped.length ?? 0) > 0 || (report?.missing.length ?? 0) > 0
}

/** The block and the prop of a problem, named as the block definition names them in the admin language. */
export interface ProblemPlace {
  block: string
  field: string
}

/** Names the prop `prop` of the block at `location` (position, then slot name and position per nesting level) of a version's block tree. */
export type BlockNamer = (location: readonly (string | number)[], prop: string) => ProblemPlace

/**
 * A namer for the blocks of one version: the block by its type label and position, the prop by its field label.
 * `unnamed` words a block the version no longer holds a node for.
 */
export function blockNamer(
  blocks: unknown,
  definitions: readonly SerializedBlock[],
  lang: string,
  unnamed: (position: number) => string,
): BlockNamer {
  const byType = new Map(definitions.map((def) => [def.name, def]))
  return (location, prop) => {
    let list = asBlocks(blocks)
    let node: BlockNode | undefined
    for (let at = 0; at < location.length; at += 3) {
      node = list[Number(location[at])]
      list = asBlocks(node?.slots?.[String(location[at + 2])])
    }
    const position = Number(location[location.length - 1]) + 1
    const def = node === undefined ? undefined : byType.get(node.type)
    return {
      block:
        node === undefined
          ? unnamed(position)
          : `${resolveLocalized(def?.label, lang) ?? humanizeFieldName(node.type)} ${position}`,
      field: node === undefined ? '' : (resolveLocalized(def?.fields[prop]?.label, lang) ?? humanizeFieldName(prop)),
    }
  }
}

/** How `restoreProblems` words a schema problem: `message` turns the validator's text into the admin's, `blockName` and `block` name the block prop it concerns. */
export interface ProblemWording {
  /** `null` for a text the admin has no words for, which gets no line. */
  message: (message: string) => string | null
  /** The text for a reference to nothing in `target`, `media` for a file. */
  missing: (target: string) => string
  /** Whether a worded message only repeats another problem of the same place without adding to it. */
  redundant: (message: string) => boolean
  blockName: BlockNamer
  block: (block: string, field: string, text: string) => string
  /** The field the refusing step checks by a schema of its own, whose problem paths lead into the value of that field. */
  checked?: string
  /** The place the way `segments` into the list `field` leads to; `field` is absent where the refusing step names none. */
  position: (segments: readonly string[], field?: string) => string
  /** The text for a file of another type than the field accepts. */
  mediaType: (accept: readonly string[], contentType: string) => string
  /** The text in HTML the server does not read, where that is why it refused. */
  unread?: UnreadText
}

const BLOCK_PROP_PATH = /^\/?(\d+(?:\/slots\/[^/]+\/\d+)*)\/props\/([^/]+)/

const asLocation = (path: string): (string | number)[] =>
  path.split('/').map((part) => (/^\d+$/.test(part) ? Number(part) : part))

function placeName(path: string, labels: Record<string, string>, wording: ProblemWording): string | undefined {
  const segments = segmentsOf(path)
  const [first] = segments
  if (first !== undefined && /^\d+$/.test(first)) return wording.position(segments, wording.checked)
  const field = wording.checked ?? first
  return field === undefined ? undefined : (labels[field] ?? humanizeFieldName(field))
}

function blockProblems(
  problems: readonly { path: string; message: string }[],
  labels: Record<string, string>,
  wording: ProblemWording,
  said: ReadonlySet<string | null>,
): string[] {
  const lines: string[] = []
  const places = new Map<string, { place: ProblemPlace; texts: string[] }>()
  for (const problem of problems) {
    const at = BLOCK_PROP_PATH.exec(problem.path)
    if (!at) {
      const text = wording.message(problem.message)
      const name = placeName(problem.path, labels, wording)
      if (text === null || (name === undefined && said.has(text))) continue
      lines.push(name === undefined ? text : `${name}: ${text}`)
      continue
    }
    const key = `${at[1]}/${at[2]}`
    const place = places.get(key) ?? { place: wording.blockName(asLocation(at[1] ?? ''), at[2] ?? ''), texts: [] }
    place.texts.push(problem.message)
    places.set(key, place)
  }
  for (const { place, texts } of places.values()) {
    const informative = texts.filter((text) => !wording.redundant(text))
    for (const text of new Set((informative.length > 0 ? informative : texts).map(wording.message))) {
      if (text !== null)
        lines.push(place.field ? wording.block(place.block, place.field, text) : `${place.block}: ${text}`)
    }
  }
  return lines
}

function placedLine(
  field: string,
  path: readonly (string | number)[],
  text: string,
  labels: Record<string, string>,
  wording: ProblemWording,
): string {
  const propAt = path.lastIndexOf('props')
  const prop = path[propAt + 1]
  const [row, ...inRow] = propAt > 0 ? path.slice(propAt + 2) : path
  if (typeof row === 'number' && inRow.length > 0) return `${wording.position(path.map(String), field)}: ${text}`
  if (propAt <= 0 || typeof prop !== 'string') return `${labels[field] ?? humanizeFieldName(field)}: ${text}`
  const place = wording.blockName(path.slice(0, propAt), prop)
  return place.field ? wording.block(place.block, place.field, text) : `${place.block}: ${text}`
}

/** One line for each thing a refused restore names, in the admin's words: by field label or block name, never by its path. */
export function restoreProblems(
  details: ApiErrorDetails | undefined,
  labels: Record<string, string>,
  wording: ProblemWording,
): string[] {
  const lines: string[] = []
  const said = new Set<string | null>()
  const referring = new Set((details?.refs ?? []).map((ref) => ref.field))
  for (const entry of details?.fields ?? []) {
    if (referring.has(entry.field)) continue
    const text = wording.message(entry.message)
    if (text === null) continue
    said.add(text)
    lines.push(`${labels[entry.field] ?? humanizeFieldName(entry.field)}: ${text}`)
  }
  lines.push(...blockProblems(withoutNullBranch(details?.problems ?? []), labels, wording, said))
  for (const ref of details?.refs ?? []) {
    if (ref.contentType !== undefined && ref.accept !== undefined) {
      lines.push(placedLine(ref.field, ref.path ?? [], wording.mediaType(ref.accept, ref.contentType), labels, wording))
      continue
    }
    lines.push(`${labels[ref.field] ?? humanizeFieldName(ref.field)}: ${wording.missing(ref.to)}`)
  }
  const { unread } = wording
  if (unread !== undefined && unread.field !== '')
    lines.push(`${wording.position(unread.pointer.split('/').slice(2), unread.field)}: ${unread.cause}`)
  return [...new Set(lines)]
}

export type RestoreConsequence =
  | { kind: 'status'; change: 'offline' | 'live' | 'republish'; allLocales: boolean; files: boolean }
  | { kind: 'address'; from: string; to: string; allLocales: boolean; redirect: boolean }
  | { kind: 'parent'; allLocales: boolean; redirect: boolean }
  | { kind: 'shared'; fields: string[] }
  | { kind: 'hidden' | 'shown'; blocks: BlockNode[] }

/** The saved record and the settings of its collection that decide what restoring a version changes beyond its content. */
export interface RestoreBaseline {
  /** The saved record in the editor's form, not the editor's current content. */
  savedValues: Record<string, unknown>
  fieldKeys: readonly string[]
  /** What the editor holds for a field stored as `null`; for a date range or the status that is not `null` itself. */
  emptyValues: Record<string, unknown>
  blocksField: string
  workflow: { field: string; live: string } | undefined
  startPage: StartPage | undefined
  /** The fields a restore of one language writes for every language. */
  sharedFields: readonly string[]
  /** Whether moving a live page records a redirect. */
  redirects: boolean
  /** Whether the pages are delivered as files, which a page going offline removes. */
  delivery: boolean
}

const pathOf = (slug: unknown): string => `/${typeof slug === 'string' ? slug : ''}`

function heldAgainst(
  snapshot: Record<string, unknown>,
  { savedValues, fieldKeys, blocksField, emptyValues, startPage }: RestoreBaseline,
  locale?: string,
) {
  const comparable =
    fieldKeys.includes('slug') && 'slug' in snapshot
      ? { ...snapshot, slug: slugFromWire(snapshot.slug, startPage?.field === 'slug' ? startPage.slug : undefined) }
      : snapshot
  return {
    comparable,
    diff: diffRevision(comparable, savedValues, fieldKeys, blocksField, undefined, emptyValues, locale),
  }
}

/** Whether `snapshot` holds what the saved record holds. */
export const holdsSaved = (snapshot: Record<string, unknown>, baseline: RestoreBaseline, locale?: string): boolean =>
  heldAgainst(snapshot, baseline, locale).diff.equal

/**
 * What restoring `snapshot` does to the saved record besides replacing its content: the status change and what it
 * publishes or takes offline, a new address, a moved parent, fields that apply to every language, and the blocks that
 * visitors see again or no longer see. Compared with the
 * saved record, so a change the editor has not saved yet does not count. A redirect is promised only for a page that is
 * live before and after the restore. `locale` is the language of the version: its own block aliases are nothing a
 * restore changes in every language.
 */
export function restoreConsequences(
  snapshot: Record<string, unknown> | null,
  baseline: RestoreBaseline,
  locale?: string,
): RestoreConsequence[] {
  if (snapshot === null) return []
  const { savedValues, workflow } = baseline
  const { comparable, diff } = heldAgainst(snapshot, baseline, locale)
  const changed = new Set(diff.fields)
  if (diff.aliases.length > 0 && diff.aliases.every((change) => change.locale === locale))
    changed.delete(BLOCK_ALIASES_FIELD)
  const everyLocale = (field: string) => baseline.sharedFields.includes(field)
  const consequences: RestoreConsequence[] = []

  let wasLive = true
  let willBeLive = true
  if (workflow) {
    const restored = comparable[workflow.field]
    wasLive = savedValues[workflow.field] === workflow.live
    willBeLive = typeof restored === 'string' ? restored === workflow.live : wasLive
    if (wasLive || willBeLive) {
      const change = wasLive ? (willBeLive ? 'republish' : 'offline') : 'live'
      consequences.push({
        kind: 'status',
        change,
        allLocales: everyLocale(workflow.field),
        files: baseline.delivery && change === 'offline',
      })
    }
  }
  const redirect = baseline.redirects && wasLive && willBeLive
  if (changed.has('slug')) {
    consequences.push({
      kind: 'address',
      from: pathOf(savedValues.slug),
      to: pathOf(comparable.slug),
      allLocales: everyLocale('slug'),
      redirect,
    })
  }
  if (changed.has('parent')) consequences.push({ kind: 'parent', allLocales: everyLocale('parent'), redirect })
  const shared = baseline.sharedFields.filter(
    (field) => changed.has(field) && field !== 'slug' && field !== 'parent' && field !== workflow?.field,
  )
  if (shared.length > 0) consequences.push({ kind: 'shared', fields: shared })
  if (baseline.blocksField !== '') {
    const turned = visibilityChanges(
      asBlocks(savedValues[baseline.blocksField]),
      asBlocks(comparable[baseline.blocksField]),
    )
    if (turned.shown.length > 0) consequences.push({ kind: 'shown', blocks: turned.shown })
    if (turned.hidden.length > 0) consequences.push({ kind: 'hidden', blocks: turned.hidden })
  }
  return consequences
}
