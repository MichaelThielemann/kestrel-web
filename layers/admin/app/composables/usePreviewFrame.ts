import { computed, onMounted, onUnmounted, ref, type Ref } from 'vue'
import { PRESETS, matchPreset, fitScale, fillWidth, resolveDim, clampDim, DIM_MIN, WIDTH_MAX, HEIGHT_MAX, type Dim, type ViewportMode, type ViewportPreset } from '../utils/preview-viewport'
import { usePreviewViewport } from './usePreviewViewport'

function contentBox(el: HTMLElement) {
  const cs = getComputedStyle(el)
  return {
    width: el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight),
    height: el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom),
  }
}

/** Size and scale of the page inside the preview stage: the picked preset or dimensions, or the fit to the stage width, where a stage wider than `desktopWidth` shows the page at the stage width and a narrower one scales the desktop width down. */
export function usePreviewFrame(stage: Ref<HTMLElement | null>, desktopWidth: number) {
  const presets = PRESETS(desktopWidth)
  const { width, height, fit, free } = usePreviewViewport(desktopWidth)
  const availW = ref(0)
  const availH = ref(0)

  const shownWidth = computed<Dim>(() => (fit.value ? fillWidth(availW.value, desktopWidth) : width.value))
  const shownHeight = computed<Dim>(() => (fit.value ? 'auto' : height.value))
  const activePreset = computed(() => (fit.value ? null : matchPreset(width.value, height.value, presets)))
  const mode = computed<ViewportMode>(() => {
    if (free.value) return 'free'
    if (fit.value) return 'desktop'
    const preset = activePreset.value
    return preset === null || preset === 'custom' ? 'free' : preset
  })

  const scale = computed(() => fitScale(availW.value, availH.value, shownWidth.value, shownHeight.value))
  const scalePct = computed(() => Math.round(scale.value * 100))
  const canvasW = computed(() => {
    const w = shownWidth.value
    return w === 'auto' ? Math.max(DIM_MIN, Math.round(availW.value / (scale.value || 1))) : w
  })
  const canvasH = computed(() => resolveDim(availH.value, shownHeight.value, scale.value, availH.value))

  const canvasStyle = computed(() => ({
    width: `${canvasW.value}px`,
    height: `${canvasH.value}px`,
    transform: `scale(${scale.value})`,
    transformOrigin: 'top left',
  }))
  const viewportStyle = computed(() => ({
    width: `${canvasW.value * scale.value}px`,
    height: `${canvasH.value * scale.value}px`,
  }))

  function selectPreset(p: ViewportPreset): void {
    free.value = false
    width.value = p.w
    height.value = p.h
  }

  function selectFree(): void {
    const current = shownWidth.value
    free.value = true
    width.value = current
    height.value = shownHeight.value
  }

  function selectMode(next: ViewportMode): void {
    if (next === 'free') selectFree()
    else if (next === 'desktop' && fit.value && !free.value) return
    else selectPreset(presets.find((p) => p.key === next) ?? presets[0]!)
  }

  function fitToWidth(): void {
    free.value = false
    fit.value = true
  }

  function commitDim(target: 'w' | 'h', el: HTMLInputElement): void {
    let value: Dim
    if (el.value === '') {
      if (el.validity?.badInput) return
      value = 'auto'
    } else {
      const v = clampDim(Number(el.value), DIM_MIN, target === 'w' ? WIDTH_MAX : HEIGHT_MAX)
      if (v === null) return
      value = v
    }
    if (target === 'w') {
      if (fit.value) height.value = 'auto'
      width.value = value
    } else {
      if (fit.value) width.value = shownWidth.value
      height.value = value
    }
  }

  let ro: ResizeObserver | null = null
  function measure(el: HTMLElement): void {
    const b = contentBox(el)
    availW.value = b.width
    availH.value = b.height
  }

  onMounted(() => {
    const el = stage.value
    if (!el || typeof ResizeObserver === 'undefined') return
    ro = new ResizeObserver(() => measure(el))
    ro.observe(el)
    measure(el)
  })
  onUnmounted(() => {
    ro?.disconnect()
    ro = null
  })

  return { presets, width, height, fit, mode, shownWidth, activePreset, scale, scalePct, canvasStyle, viewportStyle, selectPreset, selectMode, fitToWidth, commitDim }
}
