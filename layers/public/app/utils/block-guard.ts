import { defineComponent } from 'vue'

type Push = (part: unknown) => void
type ServerSlot = (props: Record<string, never>, push: Push, parent: unknown, scopeId: string) => void

interface GuardProps {
  failed: () => boolean
  report: (error: unknown) => void
}

const LEFT_OUT = '<!---->'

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
  ctx.$slots.default({}, (part) => { parts.push(part) }, parent, '')
  if (!isPending(parts)) {
    push(ctx.failed() ? LEFT_OUT : parts)
    return
  }
  push(htmlOf(parts).then((html) => (ctx.failed() ? LEFT_OUT : html), (error: unknown) => {
    ctx.report(error)
    return LEFT_OUT
  }))
}

/**
 * Renders its slot and, on the server, puts nothing in its place when the slot failed: Vue keeps what a component wrote
 * before it threw, with its elements left open. `failed` tells whether an error was captured below, `report` takes one
 * that escaped the capture.
 */
export default Object.assign(
  defineComponent((_props: GuardProps, { slots }) => () => slots.default?.({})[0], { name: 'BlockGuard', props: ['failed', 'report'] }),
  { ssrRender },
)
