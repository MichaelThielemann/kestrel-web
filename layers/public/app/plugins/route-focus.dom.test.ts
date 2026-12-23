import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import routeFocus from './route-focus.client'

describe('the route focus plugin', () => {
  let finish: () => void = () => undefined
  let main: HTMLElement

  async function install(): Promise<void> {
    const nuxtApp = useNuxtApp()
    vi.spyOn(nuxtApp, 'hook').mockImplementation((name, callback) => {
      if (name === 'page:finish') finish = () => void callback(undefined)
      return () => undefined
    })
    await nuxtApp.runWithContext(() => routeFocus(nuxtApp))
  }

  async function navigate(to: string): Promise<void> {
    await useRouter().push(to)
    finish()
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

  it('leaves focus and scroll position to the anchor when the hash names an element', async () => {
    const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined)
    const team = document.createElement('h2')
    team.id = 'team'
    main.append(team)
    await install()
    await navigate('/en/about#team')
    expect(document.activeElement).not.toBe(main)
    expect(scroll).not.toHaveBeenCalled()
  })

  it('treats a hash that names no element as none: top of the page and focus on the main landmark', async () => {
    const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined)
    await install()
    await navigate('/en/about#suche=Anfahrt')
    expect(scroll).toHaveBeenCalledWith({ top: 0, left: 0, behavior: 'instant' })
    expect(document.activeElement).toBe(main)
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

    it('still goes to the top for a hash that names no element', async () => {
      const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined)
      useRuntimeConfig().public.kestrelRouteFocus = false
      await install()
      await navigate('/en/about#suche=Anfahrt')
      expect(scroll).toHaveBeenCalledWith({ top: 0, left: 0, behavior: 'instant' })
      expect(document.activeElement).not.toBe(main)
    })
  })
})
