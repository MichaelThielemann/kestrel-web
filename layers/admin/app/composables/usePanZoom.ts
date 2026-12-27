import {
  centredCrop,
  cropForRatio,
  parseFraming,
  type PixelCrop,
} from '@michaelthielemann/kestrel-images-default/framing'
import { computed, onMounted, onUnmounted, ref, type Ref } from 'vue'
import type { MediaRect } from '../types/api'
import { snapCentre, snapThreshold, type SnapGuide } from '../utils/crop-snap'
import { usePointerDrag, type PointerDragPoint } from './usePointerDrag'

export interface PanZoomOptions {
  ratio: () => string
  width: () => number
  height: () => number
  focus: () => MediaRect | null
  crop: () => MediaRect | null
  commit: (rect: MediaRect) => void
  maxZoom: () => number
  disabled: () => boolean
  /** Whether dragging, pinching and the wheel snap the crop to the guides of the frame; Alt held during the gesture places it freely. */
  snap?: () => boolean
}

const MIN_CROP_SIDE = 64
const ZOOM_STEP = 1.25
const WHEEL_SPEED = { fine: 0.0008, coarse: 0.0022, pinch: 0.002 }
const LINE_HEIGHT = 16
const GUIDE_LINGER = 600

function round(value: number): number {
  return Math.round(value * 10000) / 10000
}

interface View {
  cx: number
  cy: number
  z: number
}

function sameCrop(a: PixelCrop, b: PixelCrop): boolean {
  return a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height
}

/** `surface`, when given, is the element a drag may start on in place of `frame`; positions are still measured against `frame`, and the wheel and trackpad pinch act on `frame` only. */
export function usePanZoom(frame: Ref<HTMLElement | null>, opts: PanZoomOptions, surface?: Ref<HTMLElement | null>) {
  const centred = computed(() => centredCrop(opts.ratio(), opts.width(), opts.height()))

  const crop = computed<PixelCrop | null>(() => {
    if (!centred.value) return null
    const manual = opts.crop()
    const framing = { focus: opts.focus(), crops: manual ? { [opts.ratio()]: manual } : {} }
    return cropForRatio(framing, opts.ratio(), opts.width(), opts.height()) ?? centred.value
  })

  const zoom = computed(() => (centred.value && crop.value ? centred.value.width / crop.value.width : 1))

  function cropAt(cx: number, cy: number, z: number): PixelCrop | null {
    const base = centred.value
    if (!base) return null
    const [w, h, key] = [opts.width(), opts.height(), opts.ratio()]
    const [cw, ch] = [base.width / z, base.height / z]
    const candidate = { x: (cx - cw / 2) / w, y: (cy - ch / 2) / h, w: cw / w, h: ch / h }
    return cropForRatio({ focus: null, crops: { [key]: candidate } }, key, w, h) ?? base
  }

  const maxZoom = computed(() => {
    const base = centred.value
    if (!base) return 1
    const limit = Math.max(1, Math.min(opts.maxZoom(), Math.min(base.width, base.height) / MIN_CROP_SIDE))
    const closest = cropAt(opts.width() / 2, opts.height() / 2, limit)
    return closest ? Math.max(1, base.width / closest.width) : 1
  })

  let view: (View & { shown: PixelCrop; snapped: boolean }) | null = null
  let gesture = false
  const guides = ref<SnapGuide[]>([])
  const settledSnap = ref<SnapGuide[]>([])
  let guideTimer: ReturnType<typeof setTimeout> | null = null

  function clearGuides(): void {
    if (guideTimer !== null) clearTimeout(guideTimer)
    guideTimer = null
    if (guides.value.length) guides.value = []
  }

  function announceSnap(): void {
    if (guides.value.length) settledSnap.value = [...guides.value]
  }

  function settle(): void {
    if (gesture) return
    if (view?.snapped) view = null
    clearGuides()
  }

  function snapsFor(event: { altKey: boolean }): boolean {
    return (opts.snap?.() ?? false) && !event.altKey
  }

  function storable(rect: MediaRect): boolean {
    return parseFraming({ crops: { [opts.ratio()]: rect } }, { width: opts.width(), height: opts.height() }).ok
  }

  function commitCrop(next: PixelCrop): PixelCrop | null {
    const [w, h, key] = [opts.width(), opts.height(), opts.ratio()]
    const rect = { x: next.left / w, y: next.top / h, w: next.width / w, h: next.height / h }
    if (!storable(rect)) return null
    opts.commit(rect)
    return cropForRatio({ focus: null, crops: { [key]: rect } }, key, w, h) ?? centred.value
  }

  function place(cx: number, cy: number, nextZoom: number): void {
    const current = crop.value
    if (!current || opts.disabled()) return
    view = null
    clearGuides()
    const next = cropAt(cx, cy, Math.min(maxZoom.value, Math.max(1, nextZoom)))
    if (next && !sameCrop(next, current)) commitCrop(next)
  }

  function clampView(next: View): View | null {
    const base = centred.value
    if (!base) return null
    const z = Math.min(maxZoom.value, Math.max(1, next.z))
    const [halfW, halfH] = [base.width / z / 2, base.height / z / 2]
    const cx = Math.min(opts.width() - halfW, Math.max(halfW, next.cx))
    const cy = Math.min(opts.height() - halfH, Math.max(halfH, next.cy))
    return { cx, cy, z }
  }

  function snapped(next: View, snap: boolean): { cx: number; cy: number; guides: SnapGuide[] } {
    const base = centred.value
    const box = frame.value?.getBoundingClientRect()
    if (!snap || !base || !box) return { cx: next.cx, cy: next.cy, guides: [] }
    const [cropWidth, cropHeight] = [base.width / next.z, base.height / next.z]
    const area = opts.focus()
    const focus = area ? { x: (area.x + area.w / 2) * opts.width(), y: (area.y + area.h / 2) * opts.height() } : null
    return snapCentre(next.cx, next.cy, {
      width: opts.width(),
      height: opts.height(),
      cropWidth,
      cropHeight,
      focus,
      threshold: snapThreshold(cropWidth, box.width),
    })
  }

  function moveView(change: (from: View) => View, snap: boolean): void {
    const current = crop.value
    if (!current || opts.disabled()) return
    const held = view !== null && (gesture || (sameCrop(view.shown, current) && (snap || !view.snapped))) ? view : null
    const from = held ?? { cx: current.left + current.width / 2, cy: current.top + current.height / 2, z: zoom.value }
    const next = clampView(change(from))
    const placed = next && snapped(next, snap)
    const target = next && placed && cropAt(placed.cx, placed.cy, next.z)
    if (!next || !placed || !target) return
    guides.value = placed.guides
    const shown = held?.shown ?? current
    const snappedNow = placed.guides.length > 0
    if (sameCrop(target, shown)) view = { ...next, shown, snapped: snappedNow }
    else {
      const committed = commitCrop(target)
      view = committed ? { ...next, shown: committed, snapped: snappedNow } : null
    }
  }

  function scaleView(from: View, factor: number, anchor: PointerDragPoint): View {
    const base = centred.value
    if (!base) return from
    const z = Math.min(maxZoom.value, Math.max(1, from.z * factor))
    const [cw, ch] = [base.width / from.z, base.height / from.z]
    const a = { x: from.cx - cw / 2 + anchor.x * cw, y: from.cy - ch / 2 + anchor.y * ch }
    const keep = from.z / z
    return { cx: a.x + (from.cx - a.x) * keep, cy: a.y + (from.cy - a.y) * keep, z }
  }

  function centre(): PointerDragPoint {
    const current = crop.value
    return current ? { x: current.left + current.width / 2, y: current.top + current.height / 2 } : { x: 0, y: 0 }
  }

  function panBy(dx: number, dy: number): void {
    const c = centre()
    place(c.x + dx, c.y + dy, zoom.value)
  }

  function zoomBy(factor: number, anchor: PointerDragPoint = { x: 0.5, y: 0.5 }): void {
    const current = crop.value
    const base = centred.value
    if (!current || !base) return
    const z = Math.min(maxZoom.value, Math.max(1, zoom.value * factor))
    const scale = base.width / z / current.width
    const a = { x: current.left + anchor.x * current.width, y: current.top + anchor.y * current.height }
    const c = centre()
    place(a.x + (c.x - a.x) * scale, a.y + (c.y - a.y) * scale, z)
  }

  function zoomTo(value: number): void {
    zoomBy(value / zoom.value)
  }

  function setPosition(axis: 'x' | 'y', fraction: number): void {
    const current = crop.value
    if (!current) return
    if (axis === 'x') place(fraction * opts.width() + current.width / 2, centre().y, zoom.value)
    else place(centre().x, fraction * opts.height() + current.height / 2, zoom.value)
  }

  const position = computed(() => ({
    x: crop.value ? Math.round((crop.value.left / opts.width()) * 1000) / 10 : 0,
    y: crop.value ? Math.round((crop.value.top / opts.height()) * 1000) / 10 : 0,
  }))

  const imageStyle = computed(() => {
    const current = crop.value
    if (!current) return undefined
    const left = round((-current.left / opts.width()) * 100)
    const top = round((-current.top / opts.height()) * 100)
    return { width: `${round((opts.width() / current.width) * 100)}%`, transform: `translate(${left}%, ${top}%)` }
  })

  const ARROWS: Record<string, [number, number]> = {
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
  }

  function onKeydown(event: KeyboardEvent): void {
    if (opts.disabled() || event.metaKey) return
    if ((event.ctrlKey || event.altKey) && !event.getModifierState('AltGraph')) return
    const arrow = ARROWS[event.key]
    const step = event.shiftKey ? 0.1 : 0.01
    if (arrow) panBy(arrow[0] * step * opts.width(), arrow[1] * step * opts.height())
    else if (event.key === '+' || event.key === '=') zoomBy(ZOOM_STEP)
    else if (event.key === '-' || event.key === '_') zoomBy(1 / ZOOM_STEP)
    else return
    event.preventDefault()
  }

  const { dragging } = usePointerDrag(surface ?? frame, {
    measure: () => frame.value,
    start: () => {
      clearGuides()
      view = null
      gesture = true
    },
    move: (_point, delta, _origin, event) =>
      moveView((from) => {
        const base = centred.value
        if (!base) return from
        return {
          ...from,
          cx: from.cx - (delta.x * base.width) / from.z,
          cy: from.cy - (delta.y * base.height) / from.z,
        }
      }, snapsFor(event)),
    pinch: (scale, anchor, event) => moveView((from) => scaleView(from, scale, anchor), snapsFor(event)),
    end: () => {
      gesture = false
      announceSnap()
      settle()
    },
    disabled: opts.disabled,
  })

  let gestureScale: number | null = null

  function gestureOf(event: Event): { scale: number; clientX: number; clientY: number; altKey: boolean } | null {
    if (!('scale' in event) || !('clientX' in event) || !('clientY' in event)) return null
    const { scale, clientX, clientY } = event
    if (typeof scale !== 'number' || typeof clientX !== 'number' || typeof clientY !== 'number' || !(scale > 0))
      return null
    return { scale, clientX, clientY, altKey: 'altKey' in event && event.altKey === true }
  }

  function onGestureStart(event: Event): void {
    const pinch = gestureOf(event)
    if (!pinch || opts.disabled() || dragging.value) return
    event.preventDefault()
    clearGuides()
    view = null
    gesture = true
    gestureScale = pinch.scale
  }

  function onGestureChange(event: Event): void {
    const pinch = gestureOf(event)
    if (gestureScale === null || !pinch || !frame.value) return
    event.preventDefault()
    const factor = pinch.scale / gestureScale
    gestureScale = pinch.scale
    const box = frame.value.getBoundingClientRect()
    const anchor =
      box.width > 0 && box.height > 0
        ? { x: (pinch.clientX - box.left) / box.width, y: (pinch.clientY - box.top) / box.height }
        : { x: 0.5, y: 0.5 }
    moveView((from) => scaleView(from, factor, anchor), snapsFor(pinch))
  }

  function onGestureEnd(event: Event): void {
    if (gestureScale === null) return
    event.preventDefault()
    gestureScale = null
    gesture = false
    announceSnap()
    settle()
  }

  function settleWheel(): void {
    guideTimer = null
    announceSnap()
    settle()
  }

  function onWheel(event: WheelEvent): void {
    if (opts.disabled() || !frame.value) return
    event.preventDefault()
    if (gestureScale !== null && event.ctrlKey) return
    const box = frame.value.getBoundingClientRect()
    const anchor =
      box.width > 0 && box.height > 0
        ? { x: (event.clientX - box.left) / box.width, y: (event.clientY - box.top) / box.height }
        : undefined
    const speed = event.ctrlKey ? WHEEL_SPEED.pinch : event.shiftKey ? WHEEL_SPEED.coarse : WHEEL_SPEED.fine
    const raw = event.shiftKey && !event.ctrlKey && event.deltaY === 0 ? event.deltaX : event.deltaY
    const delta = event.deltaMode === 1 ? raw * LINE_HEIGHT : raw
    moveView((from) => scaleView(from, Math.exp(-delta * speed), anchor ?? { x: 0.5, y: 0.5 }), snapsFor(event))
    if (guideTimer !== null) clearTimeout(guideTimer)
    guideTimer = guides.value.length && !gesture ? setTimeout(settleWheel, GUIDE_LINGER) : null
  }

  let wheelTarget: HTMLElement | null = null
  onMounted(() => {
    wheelTarget = frame.value
    wheelTarget?.addEventListener('wheel', onWheel, { passive: false })
    wheelTarget?.addEventListener('gesturestart', onGestureStart, { passive: false })
    wheelTarget?.addEventListener('gesturechange', onGestureChange, { passive: false })
    wheelTarget?.addEventListener('gestureend', onGestureEnd, { passive: false })
  })
  onUnmounted(() => {
    wheelTarget?.removeEventListener('wheel', onWheel)
    wheelTarget?.removeEventListener('gesturestart', onGestureStart)
    wheelTarget?.removeEventListener('gesturechange', onGestureChange)
    wheelTarget?.removeEventListener('gestureend', onGestureEnd)
    wheelTarget = null
    gestureScale = null
    clearGuides()
  })

  return {
    crop,
    zoom,
    maxZoom,
    position,
    imageStyle,
    dragging,
    guides,
    settledSnap,
    zoomBy,
    zoomTo,
    setPosition,
    onKeydown,
    ZOOM_STEP,
  }
}
