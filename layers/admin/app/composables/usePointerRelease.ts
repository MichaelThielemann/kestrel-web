import { onMounted, onUnmounted } from 'vue'

const PRESSES = ['pointerdown', 'mousedown'] as const
const RELEASES = ['pointerup', 'pointercancel', 'mouseup'] as const

let users = 0
let down = false
const waiting = new Map<symbol, () => void>()

const press = (event: Event) => {
  if (!(event instanceof MouseEvent) || event.button === 0) down = true
}

function release() {
  down = false
  if (waiting.size > 0) setTimeout(flush, 0)
}

function flush() {
  if (down) return
  const due = [...waiting.values()]
  waiting.clear()
  for (const run of due) run()
}

function listen() {
  for (const name of PRESSES) document.addEventListener(name, press, { capture: true, passive: true })
  for (const name of RELEASES) document.addEventListener(name, release, { capture: true, passive: true })
}

function stopListening() {
  for (const name of PRESSES) document.removeEventListener(name, press, { capture: true })
  for (const name of RELEASES) document.removeEventListener(name, release, { capture: true })
  down = false
}

/**
 * Runs what moves the page at once, or, while the main button of a pointer is down, as soon as it is up: a line that
 * appears because the press took the focus from a field would otherwise move the button out from under the pointer, and
 * the click is lost. On a touch the field is left between `mousedown` and `mouseup`, which follow `pointerup`.
 */
export function usePointerRelease(): (run: () => void) => void {
  const own = Symbol('kestrel.pointerRelease')

  onMounted(() => {
    if (users++ === 0) listen()
  })
  onUnmounted(() => {
    waiting.delete(own)
    if (--users === 0) stopListening()
  })

  return (run) => {
    if (down) waiting.set(own, run)
    else run()
  }
}
