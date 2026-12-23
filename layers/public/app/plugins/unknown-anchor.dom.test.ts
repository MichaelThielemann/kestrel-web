import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { RouterScrollBehavior } from 'vue-router'
import { boundaryCast } from '#kestrel-core/app/utils/cast'
import unknownAnchor from './unknown-anchor.client'

type Answer = Awaited<ReturnType<RouterScrollBehavior>>

describe('the unknown anchor plugin', () => {
  let original: RouterScrollBehavior | undefined

  beforeEach(() => {
    original = useRouter().options.scrollBehavior
  })

  afterEach(() => {
    useRouter().options.scrollBehavior = original
    document.getElementById('team')?.remove()
  })

  async function answered(answer: Answer, to: string): Promise<unknown> {
    const nuxtApp = useNuxtApp()
    const router = useRouter()
    router.options.scrollBehavior = () => answer
    await nuxtApp.runWithContext(() => unknownAnchor(nuxtApp))
    await nuxtApp.callHook('app:suspense:resolve')
    const [path = '', hash] = to.split('#')
    const target = { ...router.currentRoute.value, path, hash: hash === undefined ? '' : `#${hash}` }
    return router.options.scrollBehavior(target, { ...router.currentRoute.value, path: '/a', hash: '' }, null)
  }

  it('starts at the top where the answer is the anchor of another page and no element has it', async () => {
    expect(await answered({ el: '#suche=x', behavior: 'auto' }, '/b#suche=x')).toEqual({ top: 0, left: 0 })
  })

  it('starts at the top with kestrelRouteFocus switched off too', async () => {
    useRuntimeConfig().public.kestrelRouteFocus = false
    try {
      expect(await answered({ el: '#suche=x' }, '/b#suche=x')).toEqual({ top: 0, left: 0 })
    } finally {
      useRuntimeConfig().public.kestrelRouteFocus = true
    }
  })

  it('keeps every other answer', async () => {
    const team = document.createElement('h2')
    team.id = 'team'
    document.body.append(team)
    const kept: [Answer, string][] = [
      [{ el: '#team' }, '/b#team'],
      [{ el: '#other' }, '/b#suche=x'],
      [{ top: 2887 }, '/b#suche=x'],
      [{ top: 0 }, '/b'],
      [false, '/b#suche=x'],
      [{ el: '#suche=x' }, '/a#suche=x'],
      [boundaryCast<Answer>(null, 'host'), '/b#suche=x'],
    ]
    for (const [answer, to] of kept) expect(await answered(answer, to), to).toEqual(answer)
  })
})
