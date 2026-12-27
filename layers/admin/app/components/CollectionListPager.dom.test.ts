import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import { selectOptionLabels } from '../utils/__fixtures__/select'
import CollectionListPager from './CollectionListPager.vue'

async function offered(maxLimit: number | undefined): Promise<string[]> {
  const wrapper = await mountSuspended(CollectionListPager, {
    attachTo: document.body,
    props: { page: 1, totalPages: 3, total: 60, perPage: 25, ...(maxLimit === undefined ? {} : { maxLimit }) },
  })
  try {
    return await selectOptionLabels(wrapper.get(`[role="combobox"][aria-label="${en['list.perPage']}"]`).element)
  } finally {
    wrapper.unmount()
  }
}

describe('the page sizes of a list pager', () => {
  it.each([
    [100, ['25', '50', '100']],
    [200, ['25', '50', '100', '200']],
    [500, ['25', '50', '100', '200', '250', '500']],
  ])('offers for a served maximum of %i only the sizes up to it', async (maximum, expected) => {
    expect(await offered(maximum)).toEqual(expected)
  })

  it('offers up to 200 when the route declares no maximum', async () => {
    expect(await offered(undefined)).toEqual(['25', '50', '100', '200'])
  })

  it('shows the size as text, not a select, when the maximum leaves a single size', async () => {
    const wrapper = await mountSuspended(CollectionListPager, {
      props: { page: 1, totalPages: 3, total: 30, perPage: 10, maxLimit: 10 },
    })
    try {
      expect(wrapper.find('[role="combobox"]').exists()).toBe(false)
      expect(wrapper.get('[data-test="per-page-fixed"]').text()).toBe(`${en['list.perPage']}10`)
    } finally {
      wrapper.unmount()
    }
  })
})
