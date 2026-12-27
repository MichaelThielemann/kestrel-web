<script setup lang="ts">
import { getCurrentInstance, inject, mergeProps, useId } from 'vue'
import { imageSizes } from '#kestrel/image-sizes'
import type { ImageMedia } from '../utils/public-shapes'
import type { ImageArtEntry } from '../utils/image-variants'
import { artBoxCss, focusObjectPosition, pickArtSources, pickImageSources } from '../utils/image-variants'
import { useMediaItem } from '../composables/useMediaItem'
import { useSiteLocale } from '../composables/useSite'
import { MISSING_IMAGE_PLACEHOLDER } from '../utils/missing-image'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    media: string | ImageMedia | null
    size: string
    sizes?: string
    art?: ImageArtEntry[]
    only?: string[]
    alt?: string | null
    loading?: 'lazy' | 'eager'
    decoding?: 'async' | 'sync' | 'auto'
    fetchpriority?: 'high' | 'low' | 'auto'
  }>(),
  { loading: 'lazy', decoding: 'async' },
)

const attrs = useAttrs()
const artKey = useId()
const scopeAttrs = inheritedScopeAttrs()
const locale = useSiteLocale()

const id = computed(() => (typeof props.media === 'string' ? props.media : (props.media?.id ?? null)))
const inline = computed(() => (typeof props.media === 'object' ? props.media : null))

const showsMissing = inject(MISSING_IMAGE_PLACEHOLDER, null)

const { data: fetched, status } = await useMediaItem(() => (inline.value ? null : id.value), locale)

const item = computed(() => inline.value ?? fetched.value ?? null)
const sources = computed(() => pickImageSources(item.value, props.size, props.only, imageSizes))
const artSources = computed(() =>
  props.art?.length ? pickArtSources(item.value, props.art, props.only, imageSizes, props.sizes) : [],
)
const missing = computed(
  () => showsMissing?.value === true && id.value !== null && status.value === 'success' && !sources.value,
)
function declaredBox(name: string): { width: number; height: number } | null {
  const declared = imageSizes.find((entry) => entry.name === name)
  return declared?.fit === 'cover' && declared.height ? { width: declared.width, height: declared.height } : null
}
const missingArtCss = computed(() => {
  if (!missing.value || !props.art?.length) return ''
  const boxes = props.art.flatMap((entry) => {
    const box = declaredBox(entry.size)
    return box ? [{ media: entry.media, ...box }] : []
  })
  return boxes.length
    ? artBoxCss(`.kestrel-missing-image:where([data-kestrel-art="${artKey}"])`, declaredBox(props.size), boxes, [])
    : ''
})
const altText = computed(() => props.alt ?? item.value?.alt ?? '')
const boxStyle = computed(() => {
  const objectPosition = focusObjectPosition(item.value?.focus)
  const position = objectPosition === undefined ? {} : { objectPosition }
  if (artSources.value.length) return { objectFit: 'cover' as const, ...position }
  if (sources.value?.variant)
    return { aspectRatio: `${sources.value.width} / ${sources.value.height}`, objectFit: 'cover' as const, ...position }
  return objectPosition === undefined ? undefined : position
})
const artSelector = `:where(img[data-kestrel-art="${artKey}"])`
const artCss = computed(() => (artSources.value.length ? artBoxCss(artSelector, sources.value, artSources.value) : ''))
useHead(() => {
  const css = artCss.value || missingArtCss.value
  return { style: css ? [{ key: `kestrel-art-${artKey}`, innerHTML: css }] : [] }
})
const imgAttrs = computed(() => ({
  src: sources.value?.src,
  srcset: sources.value?.srcset ?? undefined,
  sizes: sources.value?.srcset ? props.sizes : undefined,
  width: sources.value?.width ?? undefined,
  height: sources.value?.height ?? undefined,
  alt: altText.value,
  loading: props.loading,
  decoding: props.decoding,
  fetchpriority: props.fetchpriority,
}))

function inheritedScopeAttrs(): Record<string, string> {
  const ids: string[] = []
  let current = getCurrentInstance()
  while (current) {
    const { vnode } = current
    if (vnode.scopeId) ids.push(vnode.scopeId)
    const parent = current.parent
    current = parent && parent.subTree === current.vnode ? parent : null
  }
  return Object.fromEntries(ids.map((id) => [id, '']))
}

function imgProps() {
  const art = artSources.value.length ? { ...(artCss.value ? { 'data-kestrel-art': artKey } : {}), ...scopeAttrs } : {}
  return mergeProps(imgAttrs.value, { style: boxStyle.value }, art, attrs)
}

function placeholderProps() {
  const art = missingArtCss.value ? { 'data-kestrel-art': artKey } : {}
  const { width, height, ...rest } = attrs
  return mergeProps({ ...askedBox(declaredBox(props.size), Number(width), Number(height)) }, art, scopeAttrs, rest)
}

function askedBox(
  declared: { width: number; height: number } | null,
  width: number,
  height: number,
): { width: number; height: number } | null {
  if (width > 0 && height > 0) return { width, height }
  if (declared && width > 0) return { width, height: (width * declared.height) / declared.width }
  if (declared && height > 0) return { width: (height * declared.width) / declared.height, height }
  return declared
}
</script>

<template>
  <picture v-if="sources && artSources.length">
    <source
      v-for="source in artSources"
      :key="source.media"
      :media="source.media"
      :srcset="source.srcset"
      :sizes="source.sizes"
      :width="source.width ?? undefined"
      :height="source.height ?? undefined"
    />
    <img v-bind="imgProps()" />
  </picture>
  <img v-else-if="sources" v-bind="imgProps()" />
  <KestrelMissingImage v-else-if="missing" v-bind="placeholderProps()" />
</template>
