import { idOf } from '../../support/api.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'

test.use({ storageState: ADMIN_STATE, viewport: { width: 700, height: 900 } })

const longName = 'maximiliane-musterfrau-langenbach-veranstaltungsredaktion-nord'

test('a long user name is shown whole, breaks only after a separator, and the row menu stays reachable', async ({
  page,
  freshAdminApi,
}) => {
  const id = idOf(
    await freshAdminApi.call('POST', '/users', {
      username: longName,
      password: 'long-enough-phrase',
      roles: ['editor'],
    }),
  )
  try {
    await page.goto('/admin/system?tab=users')
    const name = page.locator('.users .record-name', { hasText: longName })
    await expect(name).toHaveText(longName)
    expect(
      await name.evaluate(
        (element) =>
          [element, ...element.querySelectorAll('*')].filter(
            (part) => getComputedStyle(part).textOverflow === 'ellipsis',
          ).length,
      ),
    ).toBe(0)
    expect(
      await name.evaluate((element) => {
        const range = document.createRange()
        const ends: string[] = []
        let top: number | undefined
        let last = ''
        const walk = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
        for (let node = walk.nextNode(); node; node = walk.nextNode()) {
          for (const [index, letter] of [...(node.textContent ?? '')].entries()) {
            range.setStart(node, index)
            range.setEnd(node, index + 1)
            const next = range.getBoundingClientRect().top
            if (top !== undefined && next > top + 6) ends.push(last)
            top = next
            last = letter
          }
        }
        return ends.filter((end) => !/[-_./@]/.test(end))
      }),
    ).toEqual([])

    expect(await page.locator('.users').evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
    const region = page.locator('.users .ui-table-scroll__region')
    expect(
      await region.evaluate((el) => el.scrollWidth <= el.clientWidth || getComputedStyle(el).overflowX === 'auto'),
    ).toBe(true)
    const menu = page.getByRole('button', { name: new RegExp(longName) })
    await region.evaluate((el) => {
      el.scrollLeft = el.scrollWidth
    })
    await expect(menu).toBeInViewport({ ratio: 1 })
  } finally {
    await freshAdminApi.raw('DELETE', `/users/${id}`, { reassignTo: null })
  }
})
