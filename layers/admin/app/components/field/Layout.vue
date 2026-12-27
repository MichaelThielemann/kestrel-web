<script setup lang="ts">
import { computed, inject, provide, useId } from 'vue'
import FieldRenderer from './Renderer.vue'
import FieldSourceView from './Source.vue'
import FieldEmptyNote from './EmptyNote.vue'
import { dropEmpty, isBlank } from '../../utils/revision-normalize'
import { sourceText } from '../../utils/translation-source'
import { emptyOutcome, type FieldSource, type EmptyShows } from '../../utils/field-source'
import { isFieldVisible } from '#kestrel-admin/utils/kestrel'
import { fieldIs } from '#kestrel-admin/types/kestrel'
import DateZone from './DateZone.vue'
import {
  dateInstantOf,
  dateZoneName,
  moveDateToZone,
  siteZoneInHelpKey,
  zoneFieldName,
  zoneFieldsOf,
} from '../../utils/kestrel/zone-field'
import { humanizeFieldName } from '../../utils/humanize'
import { siteTimeZone } from '#kestrel-core/app/utils/field-date'
import type { FieldDef, LayoutNode, LayoutTrack, Localized } from '#kestrel-admin/types/kestrel'
import { resolveLocalized } from '../../utils/localized'
import type { FieldZone } from '../../utils/field-component'
import type { RowErrorMap } from '../../utils/row-errors'
import { useT } from '#kestrel-admin/composables/useT'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'

const props = defineProps<{
  layout?: LayoutNode[]
  fields: Record<string, FieldDef>
  values: Record<string, unknown>
  errors?: Record<string, string>
  gaps?: Record<string, string>
  rowErrors?: Record<string, RowErrorMap>
  rowGaps?: Record<string, RowErrorMap>
  locale: string
  disabled?: boolean
  source?: FieldSource
  locked?: readonly string[]
}>()
const emit = defineEmits<{ update: [name: string, value: unknown] }>()
const { t, lang } = useT()
const viewOnly = useViewOnly()

const nodes = computed<LayoutNode[]>(
  () => props.layout ?? Object.keys(props.fields).map((f) => ({ kind: 'row', fields: [f], tracks: [1] })),
)

interface RenderRow {
  key: string
  fields: string[]
  cols: string
  zone?: string
}
type RenderNode =
  | { kind: 'row'; key: string; row: RenderRow }
  | { kind: 'group'; key: string; label: Localized; hint?: Localized; rows: RenderRow[] }

const zoneOwned = computed(() => zoneFieldsOf(props.fields))
provide(siteZoneInHelpKey, inject(siteZoneInHelpKey, null) ?? computed(() => zoneOwned.value.size > 0))
const isVisible = (name: string) =>
  !!props.fields[name] && !zoneOwned.value.has(name) && isFieldVisible(props.fields[name], props.values)

function zoneOf(name: string): FieldZone | undefined {
  const field = props.fields[name]
  const zone = field === undefined ? undefined : zoneFieldName(field)
  if (zone === undefined || !zoneOwned.value.has(zone)) return undefined
  const value = props.values[zone]
  return { value: typeof value === 'string' ? value : null, required: !!props.fields[zone]?.required }
}

const site = siteTimeZone()
const siteName = site.state === 'set' ? site.name : null

function zoneUsers(zone: string): string[] {
  return Object.keys(props.fields).filter((name) => zoneFieldName(props.fields[name]!) === zone && isVisible(name))
}

const zoneInfo = computed(() => {
  const info: Record<string, { label: string; at: number | undefined; keeps: boolean }> = {}
  for (const zone of zoneOwned.value) {
    const users = zoneUsers(zone)
    const names = users.map(
      (name) => resolveLocalized(props.fields[name]?.label, lang.value) ?? humanizeFieldName(name),
    )
    const base = resolveLocalized(props.fields[zone]?.label, lang.value) ?? t('field.zone.label')
    const at = users
      .map((name) => dateInstantOf(props.fields[name]!, props.values[name]))
      .find((instant) => instant !== undefined)
    info[zone] = {
      label: `${base} (${t('field.zone.forFields', { names: new Intl.ListFormat(lang.value, { style: 'long', type: 'conjunction' }).format(names) })})`,
      at,
      keeps: at !== undefined,
    }
  }
  return info
})

function zoneValue(zone: string): string | null {
  const value = props.values[zone]
  return typeof value === 'string' ? value : null
}

function changeZone(zone: string, next: string | null | undefined) {
  const chosen = next ?? null
  const required = !!props.fields[zone]?.required
  const from = dateZoneName(zoneValue(zone), required, siteName)
  const to = dateZoneName(chosen, required, siteName)
  emit('update', zone, chosen)
  if (from === null || to === null) return
  for (const name of Object.keys(props.fields)) {
    if (zoneFieldName(props.fields[name]!) !== zone) continue
    const moved = moveDateToZone(props.fields[name]!, props.values[name], from, to)
    if (moved !== props.values[name]) emit('update', name, moved)
  }
}

const holdsNothing = (value: unknown): boolean =>
  value === null || value === undefined || value === '' || (Array.isArray(value) && value.length === 0)
const canonical = (value: unknown): string => JSON.stringify(value ?? null)

interface SourceView {
  text: string
  empty: boolean
  same: boolean
}
const sourceFor = (name: string): SourceView | null => {
  const field = props.fields[name]
  if (!props.source || !field?.localized) return null
  const raw = props.source.values[name]
  const text = sourceText(t, lang.value, field, raw)
  if (text !== '') return { text, empty: false, same: canonical(props.values[name]) === canonical(raw) }
  return holdsNothing(raw) ? { text, empty: true, same: false } : null
}
const noteIds = useId()
const noteId = (name: string): string => `${noteIds}-${name}`
const emptyShows = (name: string): EmptyShows | undefined => {
  const field = props.fields[name]
  const source = props.source
  if (
    !source?.empty ||
    !field?.localized ||
    field.required ||
    isBlank(dropEmpty(source.values[name])) ||
    !isBlank(dropEmpty(props.values[name]))
  )
    return undefined
  return emptyOutcome(source.empty, name)
}
const canUnset = (name: string): boolean => !viewOnly.value && !props.locked?.includes(name)
const fieldLabel = (name: string): string =>
  resolveLocalized(props.fields[name]?.label, lang.value) ?? humanizeFieldName(name)
const CHOICE_CHROME_CH = 5
const longestChoice = (field: FieldDef | undefined): number | undefined => {
  if (field === undefined || !fieldIs(field, 'choice') || field.options.multiple || field.options.display === 'buttons')
    return undefined
  return Math.max(0, ...field.options.choices.map((c) => (resolveLocalized(c.label, lang.value) ?? c.value).length))
}
const trackToCss = (t: LayoutTrack, field: FieldDef | undefined): string => {
  if (typeof t !== 'number') return t
  const longest = longestChoice(field)
  return longest === undefined ? `${t}fr` : `minmax(min(${longest + CHOICE_CHROME_CH}ch, 50%), ${t}fr)`
}

function pruneRow(index: number, fields: string[], tracks: LayoutTrack[] = []): RenderRow {
  const kept: string[] = []
  const cols: string[] = []
  fields.forEach((name, i) => {
    if (isVisible(name)) {
      kept.push(name)
      cols.push(trackToCss(tracks[i] ?? 1, props.fields[name]))
    }
  })
  return { key: `row ${index}`, fields: kept, cols: cols.join(' ') || '1fr' }
}

const renderNodes = computed<RenderNode[]>(() => {
  const placed = new Set<string>()
  const withZones = (row: RenderRow): RenderRow[] => {
    const zones = row.fields.flatMap((name) => {
      const zone = zoneFieldName(props.fields[name]!)
      if (zone === undefined || !zoneOwned.value.has(zone) || placed.has(zone)) return []
      placed.add(zone)
      return [{ key: `zone ${zone}`, fields: [], cols: '1fr', zone }]
    })
    return row.fields.length ? [...zones, row] : zones
  }
  return nodes.value.flatMap((node, i): RenderNode[] =>
    node.kind === 'group'
      ? [
          {
            kind: 'group',
            key: `group ${i}`,
            label: node.label,
            ...(node.hint ? { hint: node.hint } : {}),
            rows: node.rows.flatMap((r, at) => withZones(pruneRow(at, r.fields, r.tracks))),
          },
        ]
      : withZones(pruneRow(i, node.fields, node.tracks)).map((row): RenderNode => ({ kind: 'row', key: row.key, row })),
  )
})
</script>

<template>
  <template v-for="node in renderNodes" :key="node.key">
    <div
      v-if="node.kind === 'group'"
      class="ui-field-group"
      role="group"
      :aria-label="resolveLocalized(node.label, lang) ?? undefined"
    >
      <div class="ui-field-group__legend">
        <KestrelSectionLabel
          :label="resolveLocalized(node.label, lang) ?? ''"
          :hint="resolveLocalized(node.hint, lang)"
        />
      </div>
      <div v-for="row in node.rows" :key="row.key" class="ui-field-row" :style="{ '--ui-field-cols': row.cols }">
        <div v-for="fname in row.fields" :key="fname" class="ui-field-cell" :data-field-key="fname">
          <FieldRenderer
            :field="fields[fname]!"
            :described-by="emptyShows(fname) ? noteId(fname) : undefined"
            :name="fname"
            :locale="locale"
            :disabled="disabled || locked?.includes(fname)"
            :error="errors?.[fname] || null"
            :gap="gaps?.[fname] ?? null"
            :row-errors="rowErrors?.[fname]"
            :row-gaps="rowGaps?.[fname]"
            :model-value="values[fname]"
            :zone="zoneOf(fname)"
            @update:model-value="(v) => emit('update', fname, v)"
          />
          <FieldEmptyNote
            v-if="emptyShows(fname)"
            :id="noteId(fname)"
            :name="fieldLabel(fname)"
            :locale="source!.locale"
            :shows="emptyShows(fname)!"
            :can-unset="canUnset(fname)"
            :locked="disabled"
            @unset="source!.empty!.unset(fname)"
          />
          <FieldSourceView
            v-if="sourceFor(fname)"
            :name="fieldLabel(fname)"
            :locale="source!.locale"
            :text="sourceFor(fname)!.text"
            :empty="sourceFor(fname)!.empty"
            :same="sourceFor(fname)!.same"
            :can-copy="!viewOnly"
            :locked="disabled"
            @copy="source!.copy(fname)"
          />
        </div>
        <div v-if="row.zone" class="ui-field-cell">
          <DateZone
            :model-value="zoneValue(row.zone)"
            :label="zoneInfo[row.zone]!.label"
            :hint="t('field.zone.moves')"
            :required="!!fields[row.zone]?.required"
            :error="errors?.[row.zone] || null"
            :site-zone="siteName"
            :at="zoneInfo[row.zone]!.at"
            :keeps="zoneInfo[row.zone]!.keeps"
            :disabled="disabled"
            @update:model-value="(v) => changeZone(row.zone!, v)"
          />
        </div>
      </div>
    </div>

    <div v-else class="ui-field-row" :style="{ '--ui-field-cols': node.row.cols }">
      <div v-for="fname in node.row.fields" :key="fname" class="ui-field-cell" :data-field-key="fname">
        <FieldRenderer
          :field="fields[fname]!"
          :described-by="emptyShows(fname) ? noteId(fname) : undefined"
          :name="fname"
          :locale="locale"
          :disabled="disabled || locked?.includes(fname)"
          :error="errors?.[fname] || null"
          :gap="gaps?.[fname] ?? null"
          :row-errors="rowErrors?.[fname]"
          :row-gaps="rowGaps?.[fname]"
          :model-value="values[fname]"
          :zone="zoneOf(fname)"
          @update:model-value="(v) => emit('update', fname, v)"
        />
        <FieldEmptyNote
          v-if="emptyShows(fname)"
          :id="noteId(fname)"
          :name="fieldLabel(fname)"
          :locale="source!.locale"
          :shows="emptyShows(fname)!"
          :can-unset="canUnset(fname)"
          :locked="disabled"
          @unset="source!.empty!.unset(fname)"
        />
        <FieldSourceView
          v-if="sourceFor(fname)"
          :name="fieldLabel(fname)"
          :locale="source!.locale"
          :text="sourceFor(fname)!.text"
          :empty="sourceFor(fname)!.empty"
          :same="sourceFor(fname)!.same"
          :can-copy="!viewOnly"
          :locked="disabled"
          @copy="source!.copy(fname)"
        />
      </div>
      <div v-if="node.row.zone" class="ui-field-cell">
        <DateZone
          :model-value="zoneValue(node.row.zone)"
          :label="zoneInfo[node.row.zone]!.label"
          :hint="t('field.zone.moves')"
          :required="!!fields[node.row.zone]?.required"
          :error="errors?.[node.row.zone] || null"
          :site-zone="siteName"
          :at="zoneInfo[node.row.zone]!.at"
          :keeps="zoneInfo[node.row.zone]!.keeps"
          :disabled="disabled"
          @update:model-value="(v) => changeZone(node.row.zone!, v)"
        />
      </div>
    </div>
  </template>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-field-row {
    display: grid;
    grid-template-columns: var(--ui-field-cols, 1fr);
    gap: var(--k-space-8);
    align-items: start;
    min-inline-size: 0;
  }
  .ui-field-cell {
    display: flex;
    flex-direction: column;
    min-inline-size: 0;
  }
  .ui-field-group {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-8);
  }
  .ui-field-group__legend {
    margin-block-end: calc(var(--k-space-8) * -1);
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);
    font-weight: var(--k-weight-medium);
    color: var(--k-text-secondary);
  }

  @media (max-width: 48rem) {
    .ui-field-row {
      grid-template-columns: 1fr;
    }
  }

  @container (max-width: 22rem) {
    .ui-field-row {
      grid-template-columns: 1fr;
    }
  }
}
</style>
