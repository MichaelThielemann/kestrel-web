import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";

test.use({ storageState: ADMIN_STATE, viewport: { width: 390, height: 844 } });

for (const tab of ["config", "modules", "pipelines"]) {
  test(`on a phone the search over the ${tab} takes the row, and the count starts below it`, async ({ page }) => {
    await page.goto(`/admin/insights?tab=${tab}`);
    const bar = page.locator(".insights-bar");
    await expect(bar).toBeVisible();
    const placed = await bar.evaluate((element) => {
      const style = getComputedStyle(element);
      const box = element.getBoundingClientRect();
      const edges = (selector: string) => element.querySelector(selector)?.getBoundingClientRect() ?? new DOMRect();
      const [start, end] = [box.left + Number.parseFloat(style.paddingLeft), box.right - Number.parseFloat(style.paddingRight)];
      const [search, count] = [edges(".insights-bar__search"), edges(".insights-bar__count")];
      return { search: [Math.round(search.left - start), Math.round(end - search.right)], count: Math.round(count.left - start), below: count.top >= search.bottom };
    });
    expect(placed).toEqual({ search: [0, 0], count: 0, below: true });
  });
}
