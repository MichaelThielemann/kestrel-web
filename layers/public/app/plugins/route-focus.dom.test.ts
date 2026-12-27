import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import routeFocus from './route-focus.client'

describe('the route focus plugin', () => {
  let finish: () => void = () => undefined
  let fail: () => void = () => undefined
  let main: HTMLElement

  async function install(): Promise<void> {
    const nuxtApp = useNuxtApp()
    vi.spyOn(nuxtApp, 'hook').mockImplementation((name, callback) => {
      if (name === 'page:finish') finish = () => void callback(undefined)
      if (name === 'app:error') fail = () => void callback(undefined)
      return () => undefined
    })
    await nuxtApp.runWithContext(() => routeFocus(nuxtApp))
  }

  function navigate(to: string): Promise<void> {
    const router = useRouter()
    Object.assign(router.currentRoute, { value: router.resolve(to) })
    finish()
    return Promise.resolve()
  }

  beforeEach(async () => {
    main = document.createElement('main')
    main.id = 'site-main'
    main.tabIndex = -1
    document.body.append(main)
    await useRouter().push('/')
  })

  afterEach(() => {
    vi.restoreAllMocks()
    main.remove()
  })

  it('leaves the focus alone when the first page finishes after hydration', async () => {
    await install()
    finish()
    expect(document.activeElement).not.toBe(main)
  })

  it('focuses the main landmark after a navigation to another path, without scrolling', async () => {
    const focus = vi.spyOn(main, 'focus')
    await install()
    await navigate('/en/about')
    expect(document.activeElement).toBe(main)
    expect(focus).toHaveBeenCalledWith({ preventScroll: true })
  })

  it('focuses the main landmark when going back to the first path', async () => {
    await install()
    await navigate('/en/about')
    main.blur()
    await navigate('/')
    expect(document.activeElement).toBe(main)
  })

  it('leaves the focus alone when only the query changes', async () => {
    await install()
    await navigate('/?page=2')
    expect(document.activeElement).not.toBe(main)
  })

  it('leaves the focus to the anchor when the hash names an element', async () => {
    const team = document.createElement('h2')
    team.id = 'team'
    main.append(team)
    await install()
    await navigate('/en/about#team')
    expect(document.activeElement).not.toBe(main)
  })

  it('treats a hash that names no element as none', async () => {
    await install()
    await navigate('/en/about#suche=Anfahrt')
    expect(document.activeElement).toBe(main)
  })

  describe('with a page transition', () => {
    let end: () => void = () => undefined
    let heading: HTMLElement

    beforeEach(() => {
      useNuxtApp()['~transitionPromise'] = new Promise<void>((resolve) => {
        end = resolve
      })
      heading = document.createElement('h2')
      heading.id = 'team'
    })

    afterEach(() => {
      delete useNuxtApp()['~transitionPromise']
      heading.remove()
    })

    async function finishTransition(): Promise<void> {
      end()
      await Promise.resolve()
    }

    it('does not wait for a transition that an error cut short', async () => {
      await install()
      await navigate('/en/about')
      fail()
      await navigate('/en/press')
      expect(document.activeElement).toBe(main)
    })

    it('goes by the route that is current once the transition ends', async () => {
      main.append(heading)
      await install()
      await navigate('/en/about#team')
      Object.assign(useRouter().currentRoute, { value: useRouter().resolve('/en/press') })
      await finishTransition()
      expect(document.activeElement).toBe(main)
    })

    it('leaves an admin path alone that became current during the transition', async () => {
      await install()
      await navigate('/en/about')
      Object.assign(useRouter().currentRoute, { value: useRouter().resolve('/admin/pages') })
      await finishTransition()
      expect(document.activeElement).not.toBe(main)
    })

    it('leaves the focus to an anchor that only the new page has', async () => {
      await install()
      await navigate('/en/about#team')
      expect(document.activeElement).not.toBe(main)
      main.append(heading)
      await finishTransition()
      expect(document.activeElement).not.toBe(main)
    })

    it('focuses the main landmark for an anchor that only the old page had', async () => {
      main.append(heading)
      await install()
      await navigate('/en/about#team')
      heading.remove()
      await finishTransition()
      expect(document.activeElement).toBe(main)
    })
  })

  it('leaves the focus alone on an admin path, and focuses once the visitor is back on the site', async () => {
    await install()
    await navigate('/admin/pages')
    expect(document.activeElement).not.toBe(main)
    await navigate('/en/about')
    expect(document.activeElement).toBe(main)
  })

  it('does nothing when the layout has no main landmark', async () => {
    main.remove()
    await install()
    await expect(navigate('/en/about')).resolves.toBeUndefined()
  })

  describe('with kestrelRouteFocus switched off', () => {
    afterEach(() => {
      useRuntimeConfig().public.kestrelRouteFocus = true
    })

    it('leaves the focus alone after a navigation to another path', async () => {
      useRuntimeConfig().public.kestrelRouteFocus = false
      await install()
      await navigate('/en/about')
      expect(document.activeElement).not.toBe(main)
    })
  })
})
