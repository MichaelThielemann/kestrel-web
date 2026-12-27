<script setup lang="ts">
import { computed } from 'vue'
import type { MediaRect } from '#kestrel-admin/types/api'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import type { MediaFramingQuestion } from '../composables/useMediaFramingSave'
import type { SaveConflict } from '../utils/save-conflict'
import { FOCUS_UNIT, cropSource, displayCrop, type FramingDraft } from '../utils/media-crop'
import { refitLines } from '../utils/media-refit'
import { originalSrc } from '../utils/media-src'
import { boundaryCast } from '#kestrel/cast'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ question: MediaFramingQuestion }>()

const { t } = useT()
const overlap = computed(() => (props.question.conflict.kind === 'overlap' ? props.question.conflict : null))

const rectOf = (draft: FramingDraft, unit: string): MediaRect | null =>
  unit === FOCUS_UNIT ? draft.focus : (draft.crops[unit] ?? null)

function placeOf(rect: MediaRect): string {
  const third = (value: number, low: string, high: string) => (value < 1 / 3 ? low : value > 2 / 3 ? high : '')
  const words = [third(rect.y + rect.h / 2, 'top', 'bottom'), third(rect.x + rect.w / 2, 'left', 'right')].filter(
    Boolean,
  )
  return words.length ? words.map((word) => t(`mediaCrop.place.${word}`)).join(' ') : t('mediaCrop.place.center')
}

function textOf(unit: string, draft: FramingDraft, other: FramingDraft): string {
  const rect = rectOf(draft, unit)
  if (!rect) return t(unit === FOCUS_UNIT ? 'mediaCrop.focusShort.none' : 'mediaCrop.auto')
  const text = t(unit === FOCUS_UNIT ? 'mediaCrop.conflict.focusSet' : 'mediaCrop.conflict.cropSet', {
    place: placeOf(rect),
  })
  const against = rectOf(other, unit)
  const ratio = against ? (rect.w * rect.h) / (against.w * against.h) : 1
  return Math.abs(ratio - 1) < 0.01
    ? text
    : t(ratio < 1 ? 'mediaCrop.conflict.smaller' : 'mediaCrop.conflict.larger', { text })
}

function captionOf(unit: string, set: boolean): string {
  if (unit === FOCUS_UNIT) return t(set ? 'mediaCrop.focusShort.set' : 'mediaCrop.focusShort.none')
  return t(set ? 'mediaCrop.manual' : 'mediaCrop.auto')
}

const labelOf = (unit: string): string =>
  unit === FOCUS_UNIT ? t('mediaCrop.focusTitle') : t('mediaCrop.ratioTitle', { key: unit })
const fields = computed<Record<string, SerializedField>>(() =>
  Object.fromEntries(
    (overlap.value?.units ?? []).map((unit) => [
      unit,
      { type: 'text', required: false, unique: false, label: labelOf(unit) },
    ]),
  ),
)
const texts = (side: 'stored' | 'mine') => {
  const open = overlap.value
  if (!open) return {}
  return Object.fromEntries(
    open.units.map((unit) => [unit, textOf(unit, open[side], open[side === 'mine' ? 'stored' : 'mine'])]),
  )
}

const conflict = computed<SaveConflict>(() => {
  const open = overlap.value
  if (!open) return { kind: 'gone' }
  return {
    kind: 'overlap',
    keep: {},
    fields: open.units,
    blocks: false,
    stored: { row: boundaryCast(open.item, 'json'), values: texts('stored'), updatedAt: open.item.updatedAt },
  }
})

function version(unit: string, side: string) {
  const open = overlap.value!
  const draft = side === 'stored' ? open.stored : open.mine
  const { width, height, item } = open
  const focus = unit === FOCUS_UNIT
  const crop = focus ? { left: 0, top: 0, width, height } : displayCrop(draft, unit, width, height)
  const set = rectOf(draft, unit) !== null
  const other = side === 'stored' ? open.mine : open.stored
  return {
    key: side,
    src: cropSource(item) ?? originalSrc(item),
    crop,
    width,
    height,
    focus: focus ? draft.focus : null,
    ratio: crop ? crop.width / crop.height : 1,
    text: textOf(unit, draft, other),
    caption: captionOf(unit, set),
    set,
  }
}

const bodyText = computed(() => {
  const open = overlap.value
  const { name } = props.question
  if (!open) return t('mediaCrop.conflict.goneBody', { name })
  if (!open.replaced) return t('mediaCrop.conflict.body', { name })
  return [t('mediaCrop.conflict.replacedBody', { name }), ...refitLines(t, open.refit, 'mediaCrop.conflict')].join(' ')
})
</script>

<template>
  <KestrelEditorConflictDialog
    :conflict="conflict"
    :fields="fields"
    :values="texts('mine')"
    blocks-field=""
    :file="question.name"
    :body-text="bodyText"
    :ask-text="t('mediaCrop.conflict.choose')"
    :gone-fix-text="t('mediaCrop.conflict.goneFix')"
    :busy="false"
    :can-recreate="false"
    :has-revisions="false"
    nested
    @resolve="(mine: string[]) => question.answer(mine)"
    @close="question.answer(null)"
  >
    <template #value="{ unit, side }">
      <span v-for="shown in [version(unit, side)]" :key="shown.key" class="framing-version">
        <span class="framing-version__picture" :style="{ '--framing-version-ratio': String(shown.ratio) }">
          <KestrelMediaCropPreview
            :src="shown.src"
            :crop="shown.crop"
            :width="shown.width"
            :height="shown.height"
            :focus="shown.focus"
          />
        </span>
        <span class="framing-version__caption" :aria-hidden="shown.set || undefined">{{ shown.caption }}</span>
        <span v-if="shown.set" class="framing-version__text">{{ shown.text }}</span>
      </span>
    </template>
  </KestrelEditorConflictDialog>
</template>

<style lang="scss" scoped>
@use '../assets/scss/mixins';

.framing-version {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--k-space-2);
}
.framing-version__picture {
  display: block;
  width: min(14rem, 100%, calc(9rem * var(--framing-version-ratio)));
}
.framing-version__caption {
  color: var(--k-text-secondary);
}
.framing-version__text {
  @include mixins.sr-only;
}
</style>
