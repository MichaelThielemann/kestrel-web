import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h } from 'vue'
import type { AdminSchema } from '#kestrel-admin/types/api'
import type { AdminCollection } from '#kestrel-admin/types/kestrel'
import { useListUrlState } from './useListUrlState'

let maximum: number | undefined = 100

function pagesCollection(): AdminSchema['collections'][number] {
  return {
    name: 'pages',
    mode: 'multi',
    translatable: false,
    routed: true,
    published: true,
    hasSlug: true,
    seo: false,
    status: false,
    layoutField: false,
    blocks: { enabled: false },
    editor: 'fields',
    nav: true,
    placement: 'rail',
    fields: {},
    capabilities: { list: { method: 'GET', path: '/pages', ...(maximum === undefined ? {} : { maxLimit: maximum }) } },
  }
}
mockNuxtImport('useSchema', () => () => ({
  schema: computed<AdminSchema>(() => ({
    locales: { all: ['en'], primary: 'en', prefixPrimary: false },
    collections: [pagesCollection()],
    features: [],
    capabilities: {},
  })),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

type ListState = ReturnType<typeof useListUrlState>

async function mountList(
  schemaMax: number | undefined,
  route: string,
  more: Partial<AdminCollection> = {},
): Promise<ListState> {
  maximum = schemaMax
  let state: ListState | undefined
  const Probe = defineComponent({
    setup() {
      state = useListUrlState({ ...pagesCollection(), ...more })
      return () => h('div')
    },
  })
  const wrapper = await mountSuspended(Probe, { route })
  mounted.push(wrapper)
  if (!state) throw new Error('expected useListUrlState to run during setup')
  return state
}

const NAME = 'kestrel-list-per-page'
const remembered = () =>
  document.cookie
    .split('; ')
    .find((entry) => entry.startsWith(`${NAME}=`))
    ?.slice(NAME.length + 1)
const remember = (value: string) => {
  document.cookie = `${NAME}=${value}; path=/`
}
const mounted: { unmount: () => void }[] = []

beforeEach(() => {
  document.cookie = `${NAME}=; Max-Age=0; path=/`
})
afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount()
})

describe('the sort of a list that names none', () => {
  const title = { title: { type: 'text' as const, required: false, unique: false } }

  it('is the newest change first', async () => {
    expect((await mountList(100, '/', { fields: title })).sort.value).toBe('-updatedAt')
  })

  it('is the first column where the account does not see when an entry was stored', async () => {
    expect((await mountList(100, '/', { fields: title, versionHidden: true })).sort.value).toBe('title')
    expect((await mountList(100, '/?sort=-updatedAt', { fields: title, versionHidden: true })).sort.value).toBe('title')
  })
})

describe('a page size in the URL', () => {
  it('above the served maximum is replaced by the largest offered size', async () => {
    const router = useRouter()
    await mountList(100, '/?perPage=500')
    await expect.poll(() => router.currentRoute.value.query.perPage).toBe('100')
  })

  it('within the maximum stays as it is and is not remembered', async () => {
    const router = useRouter()
    const { perPage } = await mountList(100, '/?perPage=50')
    expect(perPage.value).toBe(50)
    expect(router.currentRoute.value.query.perPage).toBe('50')
    expect(remembered()).toBeUndefined()
  })

  it.each(['', '0', '-3', 'viele'])('of "%s" gives way to the remembered one', async (value) => {
    remember('50')
    const router = useRouter()
    const { perPage } = await mountList(100, `/?perPage=${value}`)
    expect(perPage.value).toBe(50)
    await expect.poll(() => router.currentRoute.value.query.perPage).toBe('50')
  })
})

describe('the remembered page size', () => {
  it('is the default while nothing is remembered, and reading it remembers nothing', async () => {
    const { perPage } = await mountList(100, '/')
    expect(perPage.value).toBe(25)
    expect(remembered()).toBeUndefined()
  })

  it('is what the person chose', async () => {
    const { perPage, setPerPage } = await mountList(100, '/')
    await setPerPage(50)
    await vi.waitFor(() => expect(remembered()).toBe('50'))
    expect(perPage.value).toBe(50)
  })

  it('goes back to the default when it is deleted while the list is open, and is not written again', async () => {
    remember('50')
    const { perPage } = await mountList(100, '/')
    expect(perPage.value).toBe(50)
    useCookie(NAME).value = null
    await vi.waitFor(() => expect(perPage.value).toBe(25))
    expect(remembered()).toBeUndefined()
  })

  it.each(['1', '37', 'viele', 'true'])(
    'of "%s", which no list offers, reads as the default and stays as it is',
    async (value) => {
      remember(value)
      const { perPage } = await mountList(100, '/')
      expect(perPage.value).toBe(25)
      expect(remembered()).toBe(value)
    },
  )

  it('above what this list serves reads as the largest offered size and stays for the lists that offer it', async () => {
    remember('500')
    const { perPage } = await mountList(100, '/')
    expect(perPage.value).toBe(100)
    expect(remembered()).toBe('500')
  })

  it('is the served maximum where that is below the default', async () => {
    const { perPage } = await mountList(10, '/')
    expect(perPage.value).toBe(10)
  })
})
