import { describe, expect, it, vi } from 'vitest'
import { createSSRApp, defineComponent, onErrorCaptured, ref } from 'vue'
import { renderToString, ssrRenderComponent } from 'vue/server-renderer'
import BlockGuard from './block-guard'

type Owner = Parameters<typeof ssrRenderComponent>[3]
type Push = (part: string | ReturnType<typeof ssrRenderComponent>) => void

async function render(
  write: (push: Push, parent: Owner) => void,
  report: (error: unknown) => void = () => undefined,
): Promise<string> {
  const failed = ref(false)
  const Page = Object.assign(
    defineComponent({
      setup() {
        onErrorCaptured(() => {
          failed.value = true
          return false
        })
        return {}
      },
    }),
    {
      ssrRender(_ctx: unknown, push: Push, parent: Owner) {
        push('<main>')
        push(
          ssrRenderComponent(
            BlockGuard,
            { failed: () => failed.value, report },
            {
              default: (_props: unknown, inner: Push, owner: Owner) => {
                write(inner, owner)
              },
            },
            parent,
          ),
        )
        push('</main>')
      },
    },
  )
  return renderToString(createSSRApp(Page))
}

const throwing = Object.assign(defineComponent({}), {
  ssrRender(_ctx: unknown, push: Push) {
    push('<section><p>half')
    throw new Error('boom')
  },
})
const later = (html: string) =>
  Object.assign(
    defineComponent({
      async setup() {
        await Promise.resolve()
        return {}
      },
    }),
    {
      ssrRender(_ctx: unknown, push: Push) {
        push(html)
      },
    },
  )

describe('the guard around a block on the server', () => {
  it('passes on what a block renders, at once or later', async () => {
    expect(
      await render((push) => {
        push('<p>a</p>')
      }),
    ).toBe('<main><p>a</p></main>')
    expect(
      await render((push, parent) => {
        push('<p>a</p>')
        push(ssrRenderComponent(later('<p>b</p>'), null, null, parent))
        push('<p>c</p>')
      }),
    ).toBe('<main><p>a</p><p>b</p><p>c</p></main>')
  })

  it('leaves out a block that threw halfway, with the elements it had opened', async () => {
    expect(
      await render((push, parent) => {
        push(ssrRenderComponent(throwing, null, null, parent))
      }),
    ).toBe('<main><!--kestrel:left-out--></main>')
  })

  it('leaves out a block whose later part threw', async () => {
    expect(
      await render((push, parent) => {
        push(ssrRenderComponent(later('<p>b</p>'), null, null, parent))
        push(ssrRenderComponent(throwing, null, null, parent))
      }),
    ).toBe('<main><!--kestrel:left-out--></main>')
  })

  it('leaves out a block whose rendering was rejected past the capture, and reports it', async () => {
    const report = vi.fn()
    expect(
      await render((push) => {
        push(Promise.reject(new Error('late')))
      }, report),
    ).toBe('<main><!--kestrel:left-out--></main>')
    expect(report).toHaveBeenCalledWith(new Error('late'))
  })
})
