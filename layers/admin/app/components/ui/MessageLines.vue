<script setup lang="ts">
import { computed } from 'vue'
import { useSpokenText } from '#kestrel-admin/composables/useQuietDisclosure'
import { fixOf, linesOf, messageOf, technicalOf, type DisplayText } from '../../utils/display-text'
import { breakParts } from '../../utils/break-parts'
import { linePlaces, placeParts, type ListedPlace } from '../../utils/place-parts'

const props = withDefaults(
  defineProps<{
    text?: DisplayText | null
    copyId?: boolean
    keepNames?: boolean
    subject?: string
    linkPlaces?: boolean
    localeHref?: (locale: string) => string
    alert?: boolean
  }>(),
  {
    text: null,
    copyId: true,
    keepNames: false,
    subject: undefined,
    linkPlaces: false,
    localeHref: undefined,
    alert: false,
  },
)
const emit = defineEmits<{ place: [pointer: string] }>()

useSpokenText(() => props.text)

const message = computed(() => (props.text ? messageOf(props.text) : ''))
const blocks = computed(() => (typeof props.text === 'string' ? [] : (props.text?.blocks ?? [])))
const segments = computed(() =>
  message.value.split(/(\s+)/).map((text) => ({
    text,
    parts: /[-/]/.test(text.trim()) && /\S/.test(text) ? breakParts(text) : null,
    address: /^[^\p{L}\p{N}]*\//u.test(text),
  })),
)
const lines = computed(() => (props.text ? linesOf(props.text) : []))
const listed = computed(() => {
  const named = props.linkPlaces ? linePlaces(props.text) : []
  return named.some(({ place }) => place) ? named : []
})
const fix = computed(() => (props.text ? fixOf(props.text) : undefined))
const technical = computed(() => (props.text ? technicalOf(props.text).filter((part) => !part.server) : []))
const server = computed(() => (props.text ? technicalOf(props.text).filter((part) => part.server) : []))
const linked = computed(() => placeParts(props.linkPlaces ? props.text : null))
const places = computed(() =>
  listed.value.map(({ place, text }): ListedPlace => ({
    name: place?.label,
    leads: place?.pointer !== undefined,
    href: place?.locale === undefined ? undefined : props.localeHref?.(place.locale),
    text,
  })),
)

function go(at: number) {
  const pointer = listed.value[at]?.place?.pointer
  if (pointer !== undefined) emit('place', pointer)
}
</script>

<template>
  <component :is="server.length || places.length || $slots.facts ? 'div' : 'span'" class="ui-message-lines">
    <template v-if="blocks.length">
      <span v-for="(block, i) in blocks" :key="i" class="ui-message-lines__block">
        <span class="ui-message-lines__message" :role="alert ? 'alert' : undefined">{{ block.message }}</span>
        <KestrelUiFixLine v-if="block.fix" as="span" :fix="block.fix" />
      </span>
      <div v-if="$slots.facts" class="ui-message-lines__facts"><slot name="facts" /></div>
    </template>
    <template v-else>
      <span v-if="message || !lines.length" class="ui-message-lines__message" :role="alert ? 'alert' : undefined">
        <template v-if="linked"
          ><template v-for="(part, i) in linked" :key="i"
            ><KestrelUiPlaceLink
              v-if="part.pointer"
              class="ui-message-lines__place"
              @go="emit('place', part.pointer)"
              >{{ part.text }}</KestrelUiPlaceLink
            ><KestrelUiPlaceLink
              v-else-if="part.locale && localeHref"
              class="ui-message-lines__place"
              :href="localeHref(part.locale)"
              >{{ part.text }}</KestrelUiPlaceLink
            ><template v-else>{{ part.text }}</template></template
          ></template
        >
        <template v-else-if="keepNames"
          ><template v-for="(segment, i) in segments" :key="i"
            ><span
              v-if="segment.parts"
              class="ui-message-lines__name"
              :class="{ 'ui-message-lines__name--address': segment.address }"
              ><template v-for="(part, n) in segment.parts" :key="n">{{ part }}<wbr /></template></span
            ><template v-else>{{ segment.text }}</template></template
          ></template
        >
        <template v-else>{{ message }}</template>
      </span>
      <KestrelUiPlaceList v-if="places.length" :places="places" @go="go" />
      <template v-else
        ><span v-for="(line, i) in lines" :key="i" class="ui-message-lines__line">{{ line }}</span></template
      >
      <div v-if="$slots.facts" class="ui-message-lines__facts"><slot name="facts" /></div>
      <KestrelUiFixLine v-if="fix" as="span" :fix="fix" />
    </template>
    <KestrelServerMessage v-for="(part, i) in server" :key="i" :text="part.text" :label="subject" />
    <span v-if="technical.length" class="ui-message-lines__technical">
      <KestrelUiDotList>
        <template v-for="(part, i) in technical" :key="i">
          <template v-if="i > 0">{{ ' ' }}</template>
          <span class="ui-message-lines__part" :class="{ 'ui-message-lines__part--id': part.errorId }"
            ><span v-if="i > 0" class="ui-message-lines__sep">·&nbsp;</span>{{ part.text
            }}<KestrelErrorIdCopy
              v-if="part.errorId && copyId"
              :id="part.errorId"
              variant="ghost"
              size="sm"
              class="ui-message-lines__copy"
          /></span>
        </template>
      </KestrelUiDotList>
    </span>
  </component>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-message-lines__name {
    display: inline-block;
    max-inline-size: 100%;
    overflow-wrap: anywhere;
  }

  .ui-message-lines__name--address {
    display: inline;
  }

  .ui-message-lines__line,
  .ui-message-lines__block {
    display: block;
  }

  .ui-message-lines__block + .ui-message-lines__block {
    margin-block-start: var(--k-space-8);
  }

  .ui-message-lines__facts {
    margin-block: var(--k-space-4);

    &:last-child {
      margin-block-end: 0;
    }
  }

  .ui-message-lines__technical {
    display: block;
    margin-block-start: var(--k-space-2);
    color: var(--k-text-secondary);
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);
  }

  .server-message + .ui-message-lines__technical {
    margin-block-start: var(--k-space-4);
  }

  .ui-message-lines__sep {
    @include mixins.sr-only;
  }

  .ui-message-lines__part {
    display: inline-block;
    max-width: 100%;
    overflow-wrap: anywhere;
  }

  .ui-message-lines__part--id {
    display: inline-flex;
    align-items: center;
    overflow-wrap: normal;
    white-space: nowrap;

    &:has(.ui-message-lines__copy) {
      display: inline-flex;
      align-items: center;
    }
  }

  .ui-message-lines__copy {
    margin-inline-start: var(--k-space-2);
  }

  .ui-message-lines__part .ui-button {
    min-inline-size: var(--k-h-target-min);
    min-block-size: var(--k-h-target-min);
    margin-block: calc((var(--k-leading-sm) - var(--k-h-target-min)) / 2);
  }
}
</style>
