import { defineComponent } from 'vue'

type Push = (part: unknown) => void
type ServerSlot = (props: Record<string, never>, push: Push, parent: unknown, scopeId: string) => void

interface GuardProps {
  failed: () => boolean
  report: (error: unknown) => void
}

const LEFT_OUT_MARK = 'kestrel:left-out'
const LEFT_OUT = `<!--${LEFT_OUT_MARK}-->`

function isPending(part: unknown): boolean {
  return part instanceof Promise || (Array.isArray(part) && part.some(isPending))
}

async function htmlOf(part: unknown): Promise<string> {
  const ready = await part
  if (typeof ready === 'string') return ready
  return Array.isArray(ready) ? (await Promise.all(ready.map((inner) => htmlOf(inner)))).join('') : ''
}

function ssrRender(ctx: GuardProps & { $slots: { default: ServerSlot } }, push: Push, parent: unknown): void {
  const parts: unknown[] = []
  ctx.$slots.default(
    {},
    (part) => {
      parts.push(part)
    },
    parent,
    '',
  )
  if (!isPending(parts)) {
    push(ctx.failed() ? LEFT_OUT : parts)
    return
  }
  push(
    htmlOf(parts).then(
      (html) => (ctx.failed() ? LEFT_OUT : html),
      (error: unknown) => {
        ctx.report(error)
        return LEFT_OUT
      },
    ),
  )
}

/** Whether `node`, where a component is about to hydrate, is the mark of a block the server left out. */
export function isLeftOut(node: unknown): boolean {
  return node instanceof Comment && node.data === LEFT_OUT_MARK
}

/**
 * Renders its slot and, on the server, leaves it out when the slot failed: Vue keeps what a component wrote
 * before it threw, with its elements left open. A comment marks the place, see {@link isLeftOut}. `failed` tells
 * whether an error was captured below, `report` takes one that escaped the capture.
 */
export default Object.assign(
  defineComponent(
    (_props: GuardProps, { slots }) =>
      () =>
        slots.default?.({})[0],
    { name: 'BlockGuard', props: ['failed', 'report'] },
  ),
  { ssrRender },
)
