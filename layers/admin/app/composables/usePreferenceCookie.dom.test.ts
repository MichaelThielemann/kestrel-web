import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, type Ref } from 'vue'
import { useAdminLang } from './useAdminLang'
import { usePreviewViewport } from './usePreviewViewport'
import { useRailCollapsed } from './useRailCollapsed'
import { useRailWidth } from './useRailWidth'
import { useTheme } from './useTheme'

const mounted: { unmount: () => void }[] = []
const stored = (name: string) =>
  document.cookie
    .split('; ')
    .find((entry) => entry.startsWith(`${name}=`))
    ?.slice(name.length + 1)

async function inSetup<T>(use: () => T): Promise<T> {
  const held: { value?: T } = {}
  mounted.push(
    await mountSuspended(
      defineComponent({
        setup() {
          held.value = use()
          return () => h('div')
        },
      }),
    ),
  )
  if (held.value === undefined) throw new Error('expected the composable to run during setup')
  return held.value
}

const PREFERENCES: [
  name: string,
  value: string,
  unusable: string,
  read: () => Ref<unknown>,
  chosen: unknown,
  standard: unknown,
][] = [
  ['kestrel-admin-theme', 'dark', 'pink', () => useTheme().theme, 'dark', 'light'],
  ['kestrel-admin-lang', 'de', '', () => useAdminLang(), 'de', 'en'],
  ['kestrel-rail-collapsed', 'true', 'maybe', () => useRailCollapsed().collapsed, true, false],
  ['kestrel-rail-width', '240', 'wide', () => useRailWidth().width, 240, null],
  [
    'kestrel-preview-viewport',
    encodeURIComponent('{"w":390,"h":844}'),
    '7',
    () => usePreviewViewport(1440).width,
    390,
    1440,
  ],
]

afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount()
  for (const [name] of PREFERENCES) document.cookie = `${name}=; Max-Age=0; path=/`
})

describe.each(PREFERENCES)('the preference in %s', (name, value, unusable, read, chosen, standard) => {
  it('is the standard while nothing is remembered, and reading it remembers nothing', async () => {
    expect((await inSetup(read)).value).toEqual(standard)
    expect(stored(name)).toBeUndefined()
  })

  it('is the remembered choice, and the standard again when the cookie is deleted while it is shown', async () => {
    document.cookie = `${name}=${value}; path=/`
    const shown = await inSetup(read)
    expect(shown.value).toEqual(chosen)
    useCookie(name).value = null
    await vi.waitFor(() => expect(shown.value).toEqual(standard))
    expect(stored(name)).toBeUndefined()
  })

  it('is the standard for a stored value of no use, which stays as it is', async () => {
    document.cookie = `${name}=${unusable}; path=/`
    expect((await inSetup(read)).value).toEqual(standard)
    expect(stored(name)).toBe(unusable)
  })
})

describe('a choice', () => {
  it('is remembered when somebody makes it, and reaches every other place that shows it', async () => {
    const first = await inSetup(() => useRailCollapsed())
    const second = await inSetup(() => useRailCollapsed())
    first.toggle()
    await vi.waitFor(() => expect(second.collapsed.value).toBe(true))
    expect(stored('kestrel-rail-collapsed')).toBe('true')
  })

  it('made after the cookie was deleted is remembered with the rest of the standard', async () => {
    const { width, fit } = await inSetup(() => usePreviewViewport(1440))
    width.value = 768
    await vi.waitFor(() =>
      expect(JSON.parse(decodeURIComponent(stored('kestrel-preview-viewport') ?? '{}'))).toEqual({
        w: 768,
        h: 'auto',
        fit: false,
      }),
    )
    expect(fit.value).toBe(false)
  })
})
