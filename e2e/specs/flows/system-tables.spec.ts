import { idOf } from "../../support/api.ts";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";

test.use({ storageState: ADMIN_STATE, viewport: { width: 700, height: 900 } });

const longName = "maximiliane-musterfrau-langenbach-veranstaltungsredaktion-nord";

test("a long user name is cut, shown in full on focus, and the row menu stays reachable", async ({ page, freshAdminApi }) => {
  const id = idOf(await freshAdminApi.call("POST", "/users", { username: longName, password: "long-enough-phrase", roles: ["editor"] }));
  try {
    await page.goto("/admin/system?tab=users");
    const name = page.locator(".users .ui-clipped", { hasText: longName });
    await expect(name).toHaveAttribute("tabindex", "0");
    await name.focus();
    await expect(page.getByRole("tooltip")).toHaveText(longName);
    await page.keyboard.press("Escape");

    expect(await page.locator(".users").evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    const region = page.locator(".users .ui-table-scroll__region");
    expect(await region.evaluate((el) => el.scrollWidth <= el.clientWidth || getComputedStyle(el).overflowX === "auto")).toBe(true);
    const menu = page.getByRole("button", { name: new RegExp(longName) });
    await region.evaluate((el) => { el.scrollLeft = el.scrollWidth; });
    await expect(menu).toBeInViewport({ ratio: 1 });
  } finally {
    await freshAdminApi.raw("DELETE", `/users/${id}`, { reassignTo: null });
  }
});
